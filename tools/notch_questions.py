"""Answer only current, agent-authored questions. Keep addresses and option values server-side."""
import re
import threading
from uuid import uuid4

from notch_chat_store import ChatError
from notch_stages import PRIVATE


def pick_values(question, selected):
    options = question["options"]
    if isinstance(selected, str) and question.get("other") and selected.strip() and len(selected) <= 2000:
        return [selected.strip()]
    if question.get("multiple"):
        if not isinstance(selected, list) or not question.get("minimum", 1) <= len(selected) <= question.get("maximum", len(options)):
            raise ChatError(400, "invalid_choice")
        picks = selected
    else:
        picks = [selected]
    if any(type(n) is not int or not 0 <= n < len(options) for n in picks) or len(picks) != len(set(picks)):
        raise ChatError(400, "invalid_choice")
    return [options[n]["label"] for n in picks]


# A plain-text follow-up is a new message, never an answer to a tool approval.
# Require an explicit question and a consecutive, terminal list, not a plan or example.
_OPTION = re.compile(r"^(?:[-*•]\s+)?(?:\*\*)?([A-Ha-h1-8])[.、)）:：]\s*(?:\*\*)?(.+)$")
_ASK = re.compile(r"[?？]\s*[:：]?$|(?:请选择|请选出|请勾选|请选择一项|你选哪个|請選擇|請勾選|choose|select|pick|which (?:option|one))[^\n]{0,65}[:：]$", re.I)
_MANY = re.compile(r"多选|多選|可选多项|可選多項|select all|multiple (?:choices|options)|choose (?:one or more|all)", re.I)
SENSITIVE = re.compile(r"密码|密碼|密钥|金鑰|验证码|驗證碼|授权|授權|权限|權限|审批|審批|password|passcode|secret|api[ _-]?key|access token|approval|permission", re.I)


def listed_question(text):
    if not isinstance(text, str) or len(text) > 4000 or '```' in text or SENSITIVE.search(text) or PRIVATE.search(text):
        return
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not 3 <= len(lines) <= 12:
        return
    matches = [_OPTION.fullmatch(line) for line in lines]
    start = next((i for i, match in enumerate(matches) if match), None)
    if not start or not _ASK.search(lines[start-1].strip('*')) or not 2 <= len(lines)-start <= 8:
        return
    rows = matches[start:]
    if not all(rows):
        return
    keys = ''.join(m[1].upper() for m in rows)
    if not ('ABCDEFGH'.startswith(keys) or '12345678'.startswith(keys)):
        return
    labels = [m[2].strip().removesuffix('**').strip() for m in rows]
    if any(not label or len(label) > 240 for label in labels) or len(set(labels)) != len(labels):
        return
    title = re.split(r"[。！!]|(?<=\.)\s+", lines[start-1])[-1].strip()
    if not title or len(title)>320:
        return
    return dict(question=title, options=[dict(label=s,description="") for s in labels],
                other=True, multiple=bool(_MANY.search(title)))


class Followup:
    """A new turn or a reply in another client supersedes an outstanding text question."""
    def __init__(self, store, tag):
        self.store, self.tag = store, tag
        self.lock = threading.RLock()
        self.current = None

    def expire(self):
        with self.lock:
            if self.current:
                previous, self.current = self.current, None
                self.store.resolve_choice(previous['entry'], [])

    def sent(self, client_id):
        with self.lock:
            if self.current and client_id != "answer-" + self.current["key"]:
                self.expire()

    def offer(self, text, *, queued=False):
        q = listed_question(text)
        with self.lock:
            self.expire()
            if not q:
                return False
            key = uuid4().hex
            entry = self.store.append(dict(author=self.tag, text=q["question"], requiresConfirmation=True),
                                      choice=dict(key=key, questions=[q], queued=queued))
            self.current = dict(key=key, entry=entry, question=q, sending=False)
            return True

    def pending(self):
        with self.lock:
            return {self.current["key"]:None} if self.current else {}

    def answer(self, data, send):
        with self.lock:
            req = self.current
            if not req or data.get("key") != req["key"] or data.get("threadId") != self.tag or req["sending"]:
                raise ChatError(409, "choice_closed")
            picks = data.get("selected")
            if not isinstance(picks,list) or len(picks)!=1:
                raise ChatError(400,"invalid_choice")
            answer = '\n'.join(pick_values(req["question"],picks[0]))
            req["sending"] = True
        try:
            send(dict(author="You", threadId=self.tag, text=answer, clientId="answer-"+req["key"]))
        except Exception:
            with self.lock:
                req["sending"] = False
            raise
        with self.lock:
            if self.current is req:
                self.current = None
            self.store.resolve_choice(req["entry"],picks)
