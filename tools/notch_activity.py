"""Compact display projection for the captain rail. No raw tool arguments on the wire."""
import re
from uuid import uuid4

from notch_progress import ACTIONS, ACTION_IDS, TOPICS, RAIL_TOPICS, match
from notch_stages import PRIVATE
from notch_questions import SENSITIVE

# Only action IDs cross the UI boundary. A command, its output and file paths never do.
TOOLS = {
    "read": "read", "read_file": "read", "list_files": "read",
    "search": "search", "webSearch": "search", "web_search_call": "search",
    "grep": "search", "find": "search", "search_files": "search",
    "edit": "edit", "write": "edit", "fileChange": "edit", "apply_patch": "edit",
    "write_file": "edit", "replace": "edit", "delete": "edit", "move": "edit",
    "execute": "run", "commandExecution": "run", "exec_command": "run", "shell": "run",
    "test": "test", "run_tests": "test", "build": "build",
    "mcpToolCall": "tool", "dynamicToolCall": "tool", "fetch": "search",
    "collabAgentToolCall": "delegate", "spawn_agent": "delegate",
    "update_plan": "plan", "think": None,
}
QUESTION = re.compile(r"请(?:你|您)?(?:确认|选择|告知|提供)|請(?:你|您)?(?:確認|選擇|提供)|是否|要不要|希望我|"
                      r"你(?:想|希望|要|更|选|觉得)|您(?:想|希望|要|更|选|觉得)|"
                      r"\b(?:please (?:confirm|choose|provide)|would you|do you|should I|which|what|can you)\b", re.I)


def action(text):
    label = match(text, "en", ACTIONS)
    return next((code for code, (_, _, en) in zip(ACTION_IDS, ACTIONS) if en == label), "reply")


def question(text):
    # Keep a short, direct request, never a long answer preceding it.
    if not isinstance(text, str):
        return
    if text.count("```") % 2:
        return
    final = re.split(r"[。！!\n]|(?<=\.)\s+", text.rstrip("。！! \n"))[-1].strip()
    if (0 < len(final) <= 320 and not PRIVATE.search(final) and not SENSITIVE.search(final)
            and (final.endswith(("?", "？")) or QUESTION.match(final))
            and not final.startswith(("#", ">", "`"))):
        return final


class Activity:
    """A link owns a single ordered stream. Never infer a finished task from prose."""
    def __init__(self, store, tag, scope=None, *, source=None, session=None):
        self.store = store
        self.tag = tag
        self.scope = scope or uuid4().hex
        self.last = None
        self.source, self.session = source, session

    def observe(self, role, text, kind="message", uid=None, observed_at=None):
        feed = getattr(self.store, "progress_feed", None)
        if self.source and feed is not None:
            feed.observe(self.source,self.session,self.scope,role,text,kind,uid,observed_at)

    def question(self, questions, observed_at=None):
        self.observe("assistant", " ".join(q["question"]+" "+" · ".join(
            option["label"] for option in q["options"]) for q in questions), "question", observed_at=observed_at)

    def marker(self, code):
        self.last = code
        return dict(scope=self.scope, action=code)

    def note(self, code):
        if code and self.last != code:
            self.store.append(dict(author=self.tag, kind="status", text=code), activity=self.marker(code))

    def tool(self, kind):
        if isinstance(kind, str):
            self.note(TOOLS.get(kind))

    def reply(self, text, *, client_id=None, final=True, observed_at=None):
        if not isinstance(text, str) or not text.strip():
            return
        ask = question(text) if final else None
        self.observe("assistant", text, "question" if ask else "message", client_id, observed_at)
        marker = self.marker("wait" if ask else action(text))
        topic = match(text, "en", RAIL_TOPICS) or match(text, "en", TOPICS)
        if topic:
            marker["topic"] = topic
        for pos in range(0, len(text), 8000):
            chunk = text[pos:pos+8000]
            if not chunk.strip():
                continue
            data = dict(author=self.tag, text=chunk)
            if client_id:
                data["clientId"] = client_id+"-"+str(pos)
            if ask and pos+8000>=len(text):
                data.update(text=ask, requiresConfirmation=True)
            self.store.append(data, activity=marker)


def project_messages(batch, bridge=None, locale=None):
    """Keep receipt IDs so quiet updates, read markers and pagination still work."""
    for msg in batch.get("messages", ()):
        if msg["author"] == "You" or msg.get("choice") or msg.get("requiresConfirmation"):
            continue
        cid = msg.get("clientId") or ""
        meta = msg.get("activity")
        if not meta:
            # Pre-upgrade Codex messages, explicit CLI replies and passive progress.
            if not ((bridge and not getattr(bridge, "manual", False) and msg["author"] == bridge.tag)
                    or cid.startswith(("codex-", "output-", "progress-"))):
                continue
            text = msg.get("text", "")
            code = action(text)
            if cid.startswith("progress-"):
                code = next((c for c, (_, zh, en) in zip(ACTION_IDS, ACTIONS)
                             if text.endswith((zh, en))), code)
            meta = dict(scope="local-"+msg["author"], action=code)
        if meta["action"] in ACTION_IDS:
            language = "zh" if locale in ("zh-Hans", "zh-Hant") else "en"
            context = meta.get("topic") or match(msg.get("text",""), "en", TOPICS)
            if language=="zh":
                context = next((zh for _,zh,en in RAIL_TOPICS + TOPICS if en == context),None)
            detail = ACTIONS[ACTION_IDS.index(meta["action"])][1 if language=="zh" else 2]
            if locale in ("en", "zh-Hans"):
                meta["detail"] = " · ".join(filter(None, (context,detail)))
        msg.update(kind="status", text="", activity=meta)
        msg.pop("reply", None)
