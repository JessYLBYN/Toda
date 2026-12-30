"""Local, one-way text redaction for progress inference. No mapping back to the source."""
import re
import unicodedata

# Metadata and malformed inputs do not belong to the dialogue. Reject them before clipping.
_UNSAFE = re.compile(
    r"<(?:environment_context|system|developer|instructions|tool_result|turn_aborted|app-context|"
    r"permissions|user_instructions|send_user_message)|# AGENTS\.md|[\x00-\x08\x0b-\x1f\ud800-\udfff]",
    re.I)
_INVISIBLE = re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]")
# Persian uses a zero-width non-joiner between letters. Restore it only after
# the entire stripped message has passed the ordinary privacy checks unchanged.
_HALF_SPACE = re.compile(r"(?<=[ؠ-غف-يپچژکگی])\u200c(?=[ؠ-غف-يپچژکگی])")
_GREEK_WORD = re.compile(r"[Α-Ωα-ωΆΈΉΊΌΎΏάέήίόύώϊϋΐΰ]{2,}")
_MARK = re.compile(r"\[(?:PRIVATE|CODE|FILE|PATH|LINK|EMAIL|PERSON|PHONE)\]")
# Never pick a few characters out of a key block, authentication header or multiline secret.
_BLOCK = re.compile(r"-----\s*(?:BEGIN|END)|(?:密码|密碼|密钥|金鑰|验证码|驗證碼|"
                    r"pass(?:word|code|wd)|api[ _-]?key|secret|authorization|cookie|bearer|pwd|pin|otp|token|"
                    r"(?:access|session|refresh)[ _-]?token)[ \t]*[:：=是为]?[ \t]*\n", re.I)
_CREDENTIAL = re.compile(
    r"密码|密碼|口令|密钥|金鑰|私钥|验证码|驗證碼|"
    r"pass(?:word|code|wd)|secret|cookie|bearer|authorization|api[ _-]?key|"
    r"(?:access|refresh|auth|session)[ _-]?(?:key|token)|"
    r"(?<![a-z])(?:pwd|pin|otp|token|key)(?![a-z])\s*[:：=]|"
    r"(?<![a-z])(?:pin|otp|pwd|token(?![ \t]+(?:usage|counts?|totals?|input|output|statistics|"
    r"budget|limits?|costs?|consumption|metrics)\b))[ \t]+(?=[a-z0-9_./+=-])|"
    r"(?<![a-z])(?:sk-|kaon_pat_|gh[pousr]_|github_pat_|AKIA|xox[baprs]-|eyJ)[a-z0-9_./+=-]+|"
    r"[a-z0-9_-]{32,}", re.I | re.ASCII)
_PERSON = re.compile(r"(?:姓名|真实姓名|联系人|收件人|收货地址|身份证号?|银行卡号?|手机号|电话号码|"
                     r"用户名|邮箱地址|住址|我叫|我的名字是|"
                     r"\b(?:full name|username|user|home address|phone|e-?mail|ssn|name)\s*[:=]|"
                     r"\bmy name is\b)", re.I)
# Resume only at a strong new-clause boundary. Do not try to infer the end
# of a password from whitespace, an ASCII comma, or a period in a value.
_NEXT_CLAUSE = re.compile(r"[，。；！？]\s*(?=请|帮我|现在|接下来|正在|已完成|继续|等待|需要|不要|我想|我需要|验证|测试|但|并且|然后)")
_EMAIL = re.compile(r"""[^\s<>，。；：、！？‘’“”"'()\[\]@]{1,254}@[^\s<>，。；：、！？‘’“”"'()\[\]@]+""")
_NUMBER = re.compile(r"(?<!\d)(?:\+?(?:\d[ ()-]{0,3}){9,18}[\dXx]|"
                     r"\d{3}-\d{2}-\d{4}|(?:\d{1,3}\.){3}\d{1,3})(?!\d)")
_LINK = re.compile(r"""(?:[a-z][a-z0-9+.-]{1,20}://|www\.|mailto:|data:)[^\s<>，。；、！？"')\]]+""",re.I)
# A path may contain spaces, so consume through the next unambiguous boundary.
_PATH = re.compile(r"""(?:[a-z]:[\\/]|\\\\|(?:~|\.{1,2})?[/\\]|(?<![a-z0-9_.@-])[a-z0-9_.@-]+[/\\])[^，。；、！？\n<>"'‘’“”)\]]*""",re.I)
_FILE = re.compile(
    r"(?:(?<![a-z0-9_])(?:Dockerfile|Makefile|Procfile|Gemfile|Podfile|README|LICENSE|"
    r"CHANGELOG|Jenkinsfile|Cargo\.lock)(?![\w.-])|"
    r"(?<![a-z0-9_.-])(?:[a-z0-9_@+()~-]{1,240}\.)+[a-z][a-z0-9_-]{0,23}(?![a-z0-9_-])|"
    r"(?<![a-z0-9])\.(?:env|gitignore|npmrc|netrc|ssh|bashrc|zshrc|pem|key)(?:\.[a-z0-9_-]+)*)",re.I|re.ASCII)
_COMMAND = re.compile(
    r"(?:执行|运行|命令(?:为|是)?|[$>]|(?:^|\s)(?:run|execute))\s*[:：]?\s*"
    r"(?:sudo|git|curl|wget|pip3?|npm|pnpm|yarn|node|python[23]?|bash|zsh|sh|cd|cat|ssh|"
    r"echo|chmod|docker|kubectl|rm|grep|sed|cp|mv|ls|make|cargo|swift|go|systemctl|brew)\s+",re.I)
_CODE_LINE = re.compile(
    r"^\s*(?:#{1,2}!|#\s|//|/\*|\* |[>$%]\s|(?:from\s+\S+\s+import|import|def|class|function|"
    r"async\s+def|return|export|const|let|var|public|private|func|package|using|#include|"
    r"select|insert\s+into|update\s+\S+\s+set|delete\s+from|create\s+table|"
    r"read(?=\s+[/~-])|sudo|git|curl|wget|pip3?|npm|pnpm|yarn|node|python[23]?|bash|zsh|sh|cd|cat|ssh|"
    r"echo|chmod|docker|kubectl|rm|grep|sed|cp|mv|ls|make|cargo|swift|go\s+run)\s+)|"
    r"(?:=>|->|==|!=|:=|[{};]|</?[a-z][^>]*>|(?<![a-z0-9_.$])[a-z_$][a-z0-9_.$]*\s*\(|"
    r"(?<![\w'\"-])[\w'\"-]+\s*=(?!=)|^\s*[\[(].*[\])]\s*$)",re.I)
_IDENTIFIER = re.compile(r"(?<![a-z0-9_])[a-z][a-z0-9]*_[a-z0-9_]+|@[a-z0-9_.-]+",re.I|re.ASCII)
_SYMBOL = re.compile(r"(?<!\w)[a-zA-Z_$][a-zA-Z0-9_$]*(?=\s*(?:函数|方法|变量|接口名|类名))")
_SPACED_FILE = re.compile(
    r"(?P<verb>(?:打开|修改|备份|检查|导出|上传|编辑|删除|重命名|文件|附件)(?:了)?|"
    r"\b(?:open|edit|update|check|delete|file|upload|modify|save|created|updated|edited))"
    r"[ \t]+(?:[\w-]+[ \t]+){1,8}[\w.-]+\.[a-z][a-z0-9_-]{0,15}",re.I)
_QUOTED = re.compile(r"""["'“‘「《][^"'“”‘’「」《》\n]{1,512}["'”’」》]""")
_INDENTED = re.compile(r"^(?: {4}|\t)\S")
_FENCE = re.compile(r"(?P<ticks>```|~~~).*?(?:(?P=ticks)|\Z)",re.S)
_INLINE = re.compile(r"`+([^`\n]*)`+")

# Accept unfamiliar file extensions and CJK basenames. Keep a preceding action
# only when its boundary is explicit, never a partial basename.
_LOCAL_FILE = re.compile(r"[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af][\w@()+~-]{0,239}\.[a-zA-Z][a-zA-Z0-9_.-]{0,32}")
_FILE_ACTION = re.compile(r"^(?:我)?(?:已(?:经)?|正在|请|继续)?(?:核对|导出|检查|调整|更新|修改|创建|删除|写入|打开|读取|保存|修复|测试|编辑)(?:了)?")
_SPECIAL_FILE = re.compile(r"(?:文件名|文件名称|檔名|file ?name)\s*(?:为|是|[:：=])\s*[^，。；、！？\n]+",re.I)


def _filename(match):
    prefix = _FILE_ACTION.match(match[0])
    return (prefix[0] if prefix else "") + "[FILE]"


def _quoted(match):
    part = match[0][1:-1]
    if _FILE.search(part) or re.search(r"\.[a-zA-Z]\w*$",part):
        return "[FILE]"
    if _PATH.search(part) or _LINK.search(part):
        return "[PATH]"
    return match[0]


def _line(line):
    # Credential and contact labels may be followed by values containing spaces.
    for pattern, marker in ((_CREDENTIAL, "[PRIVATE]"), (_PERSON, "[PERSON]")):
        match = pattern.search(line)
        if match:
            line = line[:match.start()] + marker
    line = _INLINE.sub(lambda m: "[FILE]" if _FILE.fullmatch(m[1]) else "[CODE]",line)
    if "`" in line:
        return "[CODE]"
    line = _QUOTED.sub(_quoted,line)
    line = _EMAIL.sub("[EMAIL]",line) if "@" in line else line
    line = _LINK.sub("[LINK]",line)
    line = _NUMBER.sub("[PHONE]",line)
    probe = _MARK.sub(" ",line)
    # Greek questions normally end in U+003B. Ignore only the terminal
    # punctuation of natural Greek text, retaining all other code checks.
    if (probe.rstrip().endswith(";") and _GREEK_WORD.match(probe.lstrip())
            and len(_GREEK_WORD.findall(probe)) >= 2):
        probe = probe.rstrip()[:-1]
    if _CODE_LINE.search(probe) or _COMMAND.search(line):
        return "[CODE]"
    line = _PATH.sub("[PATH]",line)
    line = _SPECIAL_FILE.sub("[FILE]",line)
    line = _SPACED_FILE.sub(lambda m: m["verb"]+" [FILE]",line)
    line = _LOCAL_FILE.sub(_filename,line)
    line = _FILE.sub("[FILE]",line)
    return _IDENTIFIER.sub("[CODE]",_SYMBOL.sub("[CODE]",line))


def redact(text, limit=16000):
    """Return only a normalized local copy. No raw data in errors, traces or lookup tables."""
    if not isinstance(text,str) or not 0 < len(text) <= limit:
        return
    original = text if "\u200c" in text else None
    text = _INVISIBLE.sub("",text).replace("\r\n","\n").replace("\r","\n")
    # Fold full-width ASCII in identifiers while retaining normal CJK punctuation.
    if not text.isascii():
        text = "".join(unicodedata.normalize("NFKC",c) if "\uff01" <= c <= "\uff5e"
                       and c not in "，：；！？（）" else c for c in text)
    if _UNSAFE.search(text) or _BLOCK.search(text):
        return
    text = _FENCE.sub(" [CODE] ",text)
    lines = []
    in_code = False
    for line in text.splitlines():
        # Continuation lines without code punctuation may still be data literals.
        if _INDENTED.match(line) or (in_code and line[:1].isspace()):
            cleaned = "[CODE]"
        elif (_CREDENTIAL.search(line) or _PERSON.search(line)) and not re.search(r"[\"'‘’“”\x60]",line):
            parts = []
            offset = 0
            for boundary in _NEXT_CLAUSE.finditer(line):
                parts.extend((_line(line[offset:boundary.start()]), boundary[0]))
                offset = boundary.end()
            parts.append(_line(line[offset:]))
            cleaned = "".join(parts)
        else:
            cleaned = _line(line)
        in_code = cleaned == "[CODE]"
        if not (lines and lines[-1] == cleaned == "[CODE]"):
            lines.append(cleaned)
    result = " ".join(" ".join(lines).split())
    if not result or (_MARK.search(result) and not re.search(r"\w",_MARK.sub("",result))):
        return
    if original and _HALF_SPACE.sub("",original) == result:
        return original
    return result


def safe_text(text, limit):
    """Output and evidence must already be safe. Never silently fix a fabricated quote."""
    return isinstance(text,str) and redact(text,limit)==text


def clean_history(value):
    """Rescreen previously saved prose, leaving structural IDs and positions intact."""
    if isinstance(value,list):
        return [clean_history(item) for item in value]
    if isinstance(value,dict):
        return {k: ((redact(v) or "[PRIVATE]") if v != "" and k in
                    ("original","goal","quote","label","detail","text","hint","title","criterion")
                    else clean_history(v)) for k,v in value.items()}
    return value
