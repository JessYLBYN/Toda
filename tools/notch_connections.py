"""Local discovery and persistent, opt-in access for Toda's agent integrations."""
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import uuid
from pathlib import Path

from notch_usage_paths import cline_roots, data_dir, location
from notch_usage_sources import SOURCES
from notch_providers import PROVIDERS, credential_for, model_for
from notch_supabase import Supabase, settings

# The personal Doubao integration is paused. Never infer access from discovery.
AGENTS = {key: value for key, value in SOURCES.items() if key != "doubao" and key not in PROVIDERS}
SESSION_ONLY = {"qwen-code": "Qwen Code", "kimi-cli": "Kimi CLI", "grok-cli": "Grok CLI"}
PERMISSIONS = {"usage": set(AGENTS) | set(PROVIDERS), "progress": set(AGENTS) | set(SESSION_ONLY)}
# Only exact, attached routes may supply conversation evidence. Usage/API sources never do.
DIALOGUE = {"codex", "claude", "cursor", "antigravity", "grok-cli", "qwen-code",
            "kimi-cli", "opencode", "cline"}
COMMANDS = {
    "qwen-code": ("qwen",), "kimi-cli": ("kimi",), "grok-cli": ("grok",),
    "codex": ("codex",), "claude": ("claude",), "workbuddy": ("workbuddy",),
    "opencode": ("opencode",), "cline": ("cline",), "antigravity": ("agy",),
    "cursor": ("cursor-agent",),
}
APPS = {"codex": "Codex", "workbuddy": "WorkBuddy", "opencode": "OpenCode"}


def preview_version():
    # Reject stale form submissions across builds without expiring saved choices.
    tools = Path(__file__).resolve().parent
    assets = tools.parent / "assets/notch"
    digest = hashlib.sha256()
    paths = [tools.parent / "notch-preview.html", *tools.glob("notch_*.py"),
             *assets.glob("*.css"), *assets.glob("*.js")]
    for path in sorted(paths):
        if path.name != "usage-snapshot.js":
            digest.update(path.name.encode())
            digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
    return digest.hexdigest()[:16]


VERSION = preview_version()


def command_path(agent, home, env, platform):
    # Do not execute binaries or load config to identify software. A generic
    # 'agent' binary outside Cursor's own installation is not evidence of Cursor.
    folders = [p for p in env.get("PATH", "").split(os.pathsep) if Path(p).is_absolute()]
    folders.extend([str(home / ".local/bin"), str(home / "bin"), str(home / ".opencode/bin")])
    if platform == "win32":
        folders += [str(location(env, "APPDATA", home/"AppData/Roaming", home) / "npm"),
                    str(location(env, "LOCALAPPDATA", home/"AppData/Local", home) / "cursor-agent")]
    elif home == Path.home():
        folders += ["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin"]
    for name in COMMANDS[agent]:
        path = shutil.which(name, path=os.pathsep.join(folders))
        if path:
            return Path(path)
    if agent == "cursor":
        path = shutil.which("agent", path=os.pathsep.join(folders))
        if path and "cursor-agent" in str(Path(path).resolve()).lower():
            return Path(path)
    return None


def installed_app(name, home, env, platform):
    if platform == "darwin":
        return any((p / (name + ".app")).is_dir() for p in
                   ([home / "Applications", Path("/Applications")] if home == Path.home()
                    else [home / "Applications"]))
    if platform == "win32":
        paths = [location(env, "LOCALAPPDATA", home/"AppData/Local", home) / "Programs"]
        paths.extend(Path(env[k]) for k in ("ProgramFiles", "ProgramFiles(x86)") if env.get(k))
        return any((p / name / (name + ".exe")).is_file() for p in paths)
    return False


def probe(agent, home, env, platform):
    if command_path(agent, home, env, platform):
        return "cli"
    if agent in APPS and installed_app(APPS[agent], home, env, platform):
        return "app"
    if agent == "cline":
        for profile in (".vscode", ".vscode-insiders", ".vscode-server", ".cursor", ".windsurf"):
            if any((home / profile / "extensions").glob("saoudrizwan.claude-dev-*")):
                return "extension"
        if any(p.is_dir() for p in cline_roots(home, env, platform)):
            return "data"
    if agent == "opencode":
        root = location(env, "XDG_DATA_HOME", home / ".local/share", home) / "opencode"
        if location(env, "OPENCODE_DB", root / "opencode.db", home).is_file() or (root/"storage/message").is_dir():
            return "data"
    folders = {"codex": ("CODEX_HOME", ".codex", ("sessions", "archived_sessions")),
               "claude": ("CLAUDE_CONFIG_DIR", ".claude", ("projects",)),
               "workbuddy": ("WORKBUDDY_HOME", ".workbuddy", ("projects",)),
               "antigravity": ("TODA_AGY_BRAIN", ".gemini/antigravity-cli/brain", ("",))}
    if agent in folders:
        key, default, children = folders[agent]
        root = location(env, key, home / default, home)
        if any((root / folder).is_dir() for folder in children):
            return "data"
    root = data_dir(home, env, platform)
    if ((root / (agent + ".jsonl")).is_file() or (root/"imports"/(agent + ".toda.jsonl")).is_file()
            or any(root.glob("imports/*/" + agent + ".toda.jsonl"))):
        return "data"
    return "missing"


def valid_selection(values, kind="progress"):
    return (type(values) is list and all(type(x) is str and x in PERMISSIONS[kind] for x in values)
            and len(values) == len(set(values)))


class Conflict(Exception):
    pass


class Connections:
    def __init__(self, home=None, env=None, platform=None, version=VERSION, *, summary_provider="kaon"):
        self.home = Path(home or Path.home())
        self.env = os.environ if env is None else env
        self.platform = platform or sys.platform
        self.path = data_dir(self.home, self.env, self.platform) / "connections.json"
        cloud = settings(self.path.parent,self.env)
        self.memory = Supabase(self.path.parent,cloud) if cloud else None
        self.version = version
        # Only the server chooses a route. Other providers' credentials never imply fallback.
        self.summary_provider = (summary_provider if summary_provider in PROVIDERS
                                 and credential_for(summary_provider, self.env)
                                 and model_for(summary_provider, self.env) else "")
        self.lock = threading.RLock()

    def read(self):
        try:
            data = json.loads(self.path.read_bytes())
            if isinstance(data, dict):
                data.pop("chat", None)  # Old direct-chat grants never become agent permissions.
                data.pop("summaryProvider", None)  # Retired browser preference.
            if (not isinstance(data, dict) or not isinstance(data["version"], str)
                    or not re.fullmatch("[a-f0-9]{32}", data["revision"])
                    or not all(valid_selection(data[k], k) for k in PERMISSIONS)
                    or type(data.get("codexTasks", False)) is not bool
                    or type(data.get("codexChat", False)) is not bool
                    or not isinstance(data["since"], dict)
                    or not all(type(data["since"][k]) is int and data["since"][k] > 0 for k in data["progress"])
                    or data["language"] not in ("zh", "en")):
                raise ValueError()
        except (OSError, KeyError, TypeError, ValueError, RecursionError):
            return dict(mode="install", version=self.version, revision="", usage=[], progress=[],
                        since={}, language="en")
        # A valid selection (including an empty one) completes onboarding for
        # this local profile. New capabilities remain off until selected.
        grants = data.get("dialogueGrants")
        starts = data.get("dialogueSince")
        # A previous grant for local memory never authorizes cloud persistence or another project.
        if (not self.memory or data.get("memoryProject")!=self.memory.project
                or not isinstance(grants, dict) or not isinstance(starts, dict) or starts.keys()!=grants.keys()
                or not all(k in DIALOGUE and k in data["progress"] and type(starts[k]) is int
                           and starts[k]>=data["since"][k] and starts[k]>0
                           and isinstance(v, str) and re.fullmatch("[0-9a-f]{32}", v)
                           for k,v in grants.items())):
            data.pop("dialogueGrants", None)
            data.pop("dialogueSince", None)
        data["mode"] = "settings"
        return data

    def allowed(self):
        data = self.read()
        if data["mode"] != "settings":
            data.update(usage=[], progress=[], since={}, codexTasks=False)
        return data

    def describe(self):
        state = self.read()
        result = {k: state[k] for k in ("revision", "mode", "usage", "progress", "language")}
        result["codexTasks"] = state.get("codexTasks", False) if state["mode"] == "settings" else None
        result["codexChat"] = bool(result["codexTasks"] and state.get("codexChat"))
        agents = []
        for key, name in AGENTS.items():
            try:
                status = probe(key, self.home, self.env, self.platform)
            except (OSError, ValueError, RuntimeError):
                status = "unknown"
            agents.append(dict(id=key, name=name, detection=status))
        for key, name in SESSION_ONLY.items():
            installed = command_path(key,self.home,self.env,self.platform) is not None
            if installed or key in state["progress"]:
                agents.append(dict(id=key,name=name,detection="cli" if installed else "missing",sessionOnly=True))
        if self.summary_provider and self.memory:
            result["dialogueAgents"] = sorted(DIALOGUE)
            result["dialogueSources"] = (sorted(state.get("dialogueGrants", {}))
                                         if state.get("planSharing")==self.summary_provider else [])
        return dict(result, version=self.version, agents=agents, remotePlans=bool(self.summary_provider),
                    providers=[dict(id=k, name=p.name) for k,p in PROVIDERS.items()])

    def save(self, request, *, summary_sources=None):
        if isinstance(request, dict) and request.get("chat") == []:
            request = {k:v for k,v in request.items() if k != "chat"}
        if isinstance(request, dict):
            request = {"codexTasks": False, "codexChat": False, **request}
        dialogue = request.pop("dialogueSources", []) if isinstance(request,dict) else []
        fields = {"revision", "version", "language", "codexTasks", "codexChat", *PERMISSIONS}
        if (not isinstance(request, dict) or set(request) != fields
                or type(request["codexTasks"]) is not bool or type(request["codexChat"]) is not bool
                or (request["codexChat"] and not request["codexTasks"])
                or request["language"] not in ("zh", "en")
                or not all(valid_selection(request[k], k) for k in PERMISSIONS)):
            raise ValueError()
        with self.lock:
            old = self.allowed()
            if request["version"] != self.version or request["revision"] != old["revision"]:
                raise Conflict()
            now = time.time_ns() // 1000000
            since = {k:old["since"].get(k, now) for k in request["progress"]}
            payload = dict(request, revision=uuid.uuid4().hex, since=since)
            if self.summary_provider and since:
                payload["planSharing"] = self.summary_provider
                # A local provisioning command may consent to a narrower set
                # than a fresh save after viewing the sharing notice in Toda.
                if summary_sources is not None:
                    if not valid_selection(summary_sources) or not set(summary_sources) <= since.keys():
                        raise ValueError()
                    payload["summarySources"] = summary_sources
            if not valid_selection(dialogue) or not set(dialogue) <= DIALOGUE:
                raise ValueError()
            if dialogue:
                sources = set(payload.get("summarySources", since))
                if (not self.memory or not self.summary_provider or not set(dialogue) <= sources.intersection(since)
                        or ("codex" in dialogue and not request["codexChat"])):
                    raise ValueError()
                previous = (old.get("dialogueGrants", {}) if old.get("planSharing")==self.summary_provider else {})
                # Separate grant epoch: re-enabling access must never replay old dialogue.
                payload["memoryProject"] = self.memory.project
                payload["dialogueGrants"] = {k: previous.get(k) or uuid.uuid4().hex for k in dialogue}
                payload["dialogueSince"] = {k: old.get("dialogueSince",{}).get(k,now)
                                            if k in previous else now for k in dialogue}
            self.path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
            fd, path = tempfile.mkstemp(dir=self.path.parent, prefix=".connections-")
            try:
                with os.fdopen(fd, "w") as file:
                    json.dump(payload, file)
                    file.flush()
                    os.fsync(file.fileno())
                os.replace(path, self.path)
            finally:
                Path(path).unlink(missing_ok=True)
            return payload["revision"]
