"""Turn fresh, public assistant messages into local captain updates, never transcripts."""
import hashlib
import json
import re
import sqlite3
import threading
import time
from contextlib import closing

from notch_chat_store import ChatError
from notch_connections import AGENTS
from notch_usage_paths import native_files
from notch_usage_sources import BAD_DATA, timestamp

# Only these phrases can appear in the inbox. Never interpolate logs, user inputs,
# account details, tool arguments, hidden reasoning or even arbitrary task titles.
TOPICS = (
    (r'登录|登陆|认证|authenticat|log[ -]?in|sign[ -]?in', '登录', 'sign-in'),
    (r'多语言|翻译|本地化|translat|i18n|locali[sz]', '多语言', 'localization'),
    (r'用量|token|usage', '用量统计', 'usage'),
    (r'群聊|聊天|消息|chat|messag', '聊天', 'chat'),
    (r'动画|animation|motion', '动画', 'animation'),
    (r'界面|布局|样式|屏幕|layout|interface|\bui\b|styles?', '界面', 'interface'),
    (r'数据库|sqlite|database|postgres', '数据库', 'database'),
    (r'接口|\bapi\b|endpoint', '接口', 'API'),
    (r'配置|设置|config|settings', '配置', 'configuration'),
    (r'文档|说明|文案|documentation|readme', '文档', 'documentation'),
)
ACTIONS = (
    (r'(?<!不)(?<!无需)(?<!不用)(?<!不必)(?<!不再)(?:等待|需要|请)(?:您|你|用户|人工)?(?:的)?(?:确认|授权|批准)'
     r'|(?<!not )(?<!no longer )waiting for (?:your )?(?:approval|confirmation)|please (?:confirm|approve)',
     '等待确认', 'Waiting for confirmation'),
    (r'失败|报错|受阻|未通过|没通过|无法|\b(failed|blocked|failing)\b', '遇到问题，需排查', 'An issue needs investigation'),
    (r'(测试|验证|检查|校验).{0,12}通过|tests? passed|checks? passed', '检查通过', 'Checks passed'),
    (r'已(经)?(修复|修好|解决)|\bfixed\b', '已修复', 'Fix applied'),
    (r'已(经)?(完成|更新|实现|接好|添加)|\b(completed|implemented|updated)\b', '已更新', 'Work updated'),
    (r'测试|验证|复测|回归|\b(testing|verifying|validating|running tests)\b', '正在验证', 'Verifying changes'),
    (r'修复|修正|排查|定位|debugging|fixing|investigating', '正在排查和修复', 'Investigating a fix'),
    (r'修改|调整|更新|实现|接入|编写|editing|implementing|updating', '正在修改', 'Making changes'),
    (r'检查|查看|研究|分析|核对|checking|reviewing|inspecting', '正在检查', 'Reviewing'),
)
CAPTAINS = dict(codex=1, claude=3, workbuddy=5, opencode=7, cline=8, antigravity=9, cursor=11)


def match(text, language, rules):
    if not isinstance(text, str):
        return
    line = re.sub(r'```[\s\S]*?(?:```|$)|`[^`]*`', '', text[:2400]).strip()
    return next((zh if language == 'zh' else en for regex, zh, en in rules
                 if re.search(regex, line, re.I)), None)


def summary(text, language, context=None):
    action = match(text, language, ACTIONS)
    if action:
        return ' · '.join(filter(None, (match(text, language, TOPICS) or context, action)))


def visible_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return ' '.join(part['text'] for part in content if isinstance(part,dict)
                        and part.get('type') in ('text','input_text','output_text') and isinstance(part.get('text'),str))
    return ''


def event(source, row):
    """Only visible user and assistant turns. Skip tools and private reasoning."""
    stamp = row.get('timestamp') or row.get('created_at') or row.get('ts')
    if source == 'codex' and row.get('type') == 'response_item':
        message = row['payload']
        if message.get('type') == 'message' and message.get('role') in ('user','assistant'):
            return stamp, message['role'], visible_text(message['content'])
    if source in ('claude','workbuddy'):
        message = row.get('message') or {}
        role = message.get('role') or row.get('role') or row.get('type')
        if role in ('assistant','user'):
            return stamp, role, visible_text(message.get('content') or row.get('content'))
    if source == 'antigravity' and row.get('source') in ('MODEL','USER') and row.get('status') == 'DONE':
        role = 'assistant' if row['source'] == 'MODEL' else 'user'
        return stamp, role, visible_text(row.get('content') or row.get('text'))
    if source == 'cline':
        if row.get('role') in ('user','assistant'):
            return stamp, row['role'], visible_text(row.get('content'))
        if row.get('say') in ('text','completion_result') and not row.get('partial'):
            return stamp, 'assistant', row.get('text')


def messages(source, path, after):
    if source == 'opencode':
        if path.suffix == '.json':
            return
        with closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro',uri=True,timeout=.3)) as db:
            sql = """SELECT p.time_created, json_extract(m.data,'$.role'), json_extract(p.data, '$.text'),
                            coalesce(json_extract(m.data,'$.sessionID'),m.id) FROM part p
                     JOIN message m ON p.message_id=m.id WHERE p.time_created>=?
                     AND json_extract(m.data,'$.role') IN ('assistant','user')
                     AND json_extract(p.data,'$.type')='text' ORDER BY p.time_created DESC LIMIT 24"""
            yield from reversed(db.execute(sql, (int(after*1000),)).fetchall())
        return
    session = path.stem
    if source == 'antigravity':
        session = path.parents[2].name
    elif source == 'cline':
        session = path.parent.name
    elif source == 'codex' and session.startswith('rollout-') and len(session) > 36:
        session = session[-36:]
    if source == 'cline':
        if path.stat().st_size > 16 * 1024 * 1024:
            return
        doc = json.loads(path.read_bytes())
        rows = doc.get('messages', []) if isinstance(doc,dict) else doc
        for row in rows[-32:]:
            result = event(source,row)
            if result:
                yield (*result, session)
        return
    # Bound work on busy sessions. Look only at the tail of recent, live files.
    with path.open('rb') as stream:
        stream.seek(max(0, path.stat().st_size - 256 * 1024))
        if stream.tell():
            stream.readline(256 * 1024)
        for line in stream.read(256 * 1024).splitlines():
            try:
                result = event(source,json.loads(line))
                if result:
                    yield (*result, session)
            except BAD_DATA:
                continue


def needs_confirmation(summary_text):
    return summary_text.split(' · ')[-1] in ('等待确认', 'Waiting for confirmation')


def publish(store, source, captain, summary_text, event_id):
    opaque = hashlib.sha256(f'{source}|{event_id}'.encode()).hexdigest()
    ask = needs_confirmation(summary_text)
    return store.append(dict(requiresConfirmation=ask,kind='message' if ask else 'status',
                             clientId='progress-'+opaque,author='Captain-'+str(captain),
                             text=AGENTS[source]+' · '+summary_text,mentions=[]))


class Progress:
    def __init__(self, connections):
        self.connections = connections
        self.lock = threading.Lock()
        self.last_check = 0
        self.versions = {}
        self.recent = {}

    def request(self, store, tasks):
        # Multiple tabs can poll at the same time. One scan serves them all.
        if time.monotonic() - self.last_check < 4 or not self.lock.acquire(False):
            return
        self.last_check = time.monotonic()
        def run():
            try:
                self.scan(store, tasks)
            finally:
                self.lock.release()
        threading.Thread(target=run, daemon=True).start()

    def scan(self, store, tasks=()):
        cfg = self.connections
        state = cfg.allowed()
        now = time.time()
        for source in state['progress']:
            if source == 'cursor' or source not in CAPTAINS:  # Explicit sessions handle their own progress
                continue
            start = max(now - 60, state['since'][source] / 1000)
            latest = {}
            requests = {}
            try:
                paths = native_files(cfg.home,source,cfg.env,cfg.platform)
                for path in paths:
                    try:
                        stat = path.stat()
                        if source != 'opencode':
                            if stat.st_mtime < start or path.suffix == '.zst' or 'archived_sessions' in path.parts:
                                continue
                            version = (stat.st_mtime_ns,stat.st_size,state['since'][source])
                            if self.versions.get(path) == version:
                                continue
                        if cfg.allowed()['revision'] != state['revision']:
                            return
                        topics = {}
                        for when, role, text, key in messages(source,path,start):
                            try:
                                stamp = timestamp(when)
                            except BAD_DATA:
                                continue
                            if not start <= stamp <= now or not text:
                                continue
                            if role == 'user':
                                # A question may supply a topic, never a completion signal.
                                topics[key] = match(text, state['language'], TOPICS)
                                continue
                            progress = summary(text, state['language'], topics.get(key))
                            if progress:
                                if needs_confirmation(progress):
                                    requests[key, stamp] = progress
                                elif key not in latest or stamp > latest[key][0]:
                                    latest[key] = (stamp,progress)
                        if source != 'opencode':
                            self.versions[path] = version
                    except BAD_DATA + (OSError,sqlite3.Error):
                        continue
            except (OSError, RuntimeError):
                continue
            # Coalesce routine updates only. Keep each separate request, even if
            # two assistant turns have the same allowlisted summary.
            updates = [(stamp, key, text) for (key, stamp), text in requests.items()]
            updates.extend((stamp, key, text) for key, (stamp, text) in latest.items())
            for stamp, session, update in sorted(updates, key=lambda item: item[0]):
                prior = self.recent.get((source, session))
                if prior and (stamp <= prior[0] or (not needs_confirmation(update)
                              and stamp < prior[0]+45 and prior[1] == update)):
                    continue
                matching = [t for t in tasks if t['agentId'].casefold() == source
                            and (not t.get('sessionId') or t['sessionId'] == session)]
                captain = int(matching[0]['captainId'][:2]) if len(matching) == 1 else CAPTAINS[source]
                with cfg.lock:
                    if cfg.allowed()['revision'] != state['revision']:
                        return
                    try:
                        publish(store,source,captain,update,f'{session}|{stamp}')
                    except (ChatError,sqlite3.Error,OSError):
                        continue
                self.recent[source,session] = (stamp,update)
        self.recent = {k:v for k,v in self.recent.items() if v[0] >= now - 60 and k[0] in state['progress']}
        self.versions = {k:v for k,v in self.versions.items() if v[0] >= (now-60)*1e9}
