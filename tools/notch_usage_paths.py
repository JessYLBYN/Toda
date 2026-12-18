"""Discover local usage files relative to the account running Toda."""
import os
import sys
from pathlib import Path
from notch_providers import PROVIDERS

CAPTURE = {"cursor", "doubao"}
PIPE_SOURCES = CAPTURE | {"antigravity"} | set(PROVIDERS)


def location(env, name, default, home):
    value = env.get(name)
    if not value:
        return default
    if value == "~" or value.startswith(("~/", "~\\")):
        return home / value[2:]
    return Path(value).expanduser()


def data_dir(home, env=None, platform=None):
    env = os.environ if env is None else env
    platform = platform or sys.platform
    if platform == "darwin":
        root = home / "Library/Application Support"
    elif platform == "win32":
        root = location(env, "LOCALAPPDATA", home / "AppData/Local", home)
    else:
        root = location(env, "XDG_DATA_HOME", home / ".local/share", home)
    return location(env, "TODA_USAGE_DIR", root / "Toda/usage", home)


def capture_path(home, source, env=None, platform=None):
    return data_dir(home, env, platform) / (source + ".jsonl")


def editor_roots(home, env, platform):
    if platform == "darwin":
        root = home / "Library/Application Support"
    elif platform == "win32":
        root = location(env, "APPDATA", home / "AppData/Roaming", home)
    else:
        root = location(env, "XDG_CONFIG_HOME", home / ".config", home)
    for name in ("Code", "Code - Insiders", "Cursor", "VSCodium", "Windsurf", "Antigravity"):
        yield root / name
    if env.get("VSCODE_PORTABLE"):
        yield location(env, "VSCODE_PORTABLE", None, home) / "user-data"
    if env.get("VSCODE_AGENT_FOLDER"):
        yield location(env, "VSCODE_AGENT_FOLDER", None, home) / "data"
    for name in (".vscode-server", ".vscode-server-insiders", ".cursor-server"):
        yield home / name / "data"


def cline_roots(home, env, platform):
    config = location(env, "CLINE_DIR", home / ".cline", home)
    yield location(env, "CLINE_DATA_DIR", config / "data", home)
    yield config
    if env.get("CLINE_SANDBOX_DATA_DIR"):
        yield location(env, "CLINE_SANDBOX_DATA_DIR", None, home)
    for editor in editor_roots(home, env, platform):
        user = editor / "User"
        extension = "globalStorage/saoudrizwan.claude-dev"
        yield user / extension
        yield from user.glob("profiles/*/" + extension)


def native_files(home, source, env, platform):
    def base(name, default):
        path = location(env, name, default, home)
        if env.get(name):
            path.stat()  # Explicit overrides should produce a diagnostic if missing.
        return path

    if source == "codex":
        for folder in ("sessions", "archived_sessions"):
            directory = base("CODEX_HOME", home / ".codex") / folder
            for path in directory.rglob("*.jsonl*"):
                if path.name.endswith((".jsonl", ".jsonl.zst")):
                    yield path
    elif source == "claude":
        yield from (base("CLAUDE_CONFIG_DIR", home / ".claude") / "projects").rglob("*.jsonl")
    elif source == "workbuddy":
        yield from (base("WORKBUDDY_HOME", home / ".workbuddy") / "projects").rglob("*.jsonl")
    elif source == "antigravity":
        root = base("TODA_AGY_BRAIN", home / ".gemini/antigravity-cli/brain")
        for path in root.glob("*/.system_generated/logs/transcript*.jsonl"):
            if path.name in ("transcript.jsonl", "transcript_full.jsonl"):
                yield path
    elif source == "opencode":
        root = location(env, "XDG_DATA_HOME", home / ".local/share", home) / "opencode"
        db = base("OPENCODE_DB", root / "opencode.db")
        if db.is_file():
            yield db
        elif env.get("OPENCODE_DB"):
            raise FileNotFoundError("configured OpenCode database not found")
        else:
            yield from (root / "storage/message").rglob("*.json")
    elif source == "cline":
        for root in dict.fromkeys(cline_roots(home, env, platform)):
            yield from root.glob("tasks/*/ui_messages.json")
            yield from root.glob("sessions/*/*.messages.json")


def files(home, source, env, platform=None):
    platform = platform or sys.platform
    roots = [data_dir(home, env, platform)]
    if platform != "darwin" and not env.get("TODA_USAGE_DIR"):
        # Older builds also used this macOS-style directory on Windows/Linux.
        roots.append(home / "Library/Application Support/Toda/usage")
    # Imports remain usable if an explicit local log or database path is missing.
    for root in roots:
        imported = root / "imports" / (source + ".toda.jsonl")
        if imported.is_file():
            yield imported
        yield from root.glob("imports/*/" + source + ".toda.jsonl")
    for root in roots:
        capture = root / (source + ".jsonl")
        if source in PIPE_SOURCES and capture.is_file():
            yield capture
    yield from native_files(home, source, env, platform)
