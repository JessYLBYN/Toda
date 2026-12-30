"""Local transcript and UI are different views of the same conversation."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from notch_activity import Activity, project_messages, question
from notch_chat import task_updates
from notch_chat_store import ChatError, ChatStore
from notch_questions import Followup, listed_question


class ActivityTests(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = ChatStore(Path(folder.name) / "test.db")
        self.tag = "Captain-1"
        self.activity = Activity(self.store, self.tag, "task-one")

    def test_shared_captain_updates_keep_task_ids_from_snapshot_only(self):
        first, second = ("one", "01-curious"), ("two", "01-curious")
        tasks = {first: dict(status="Running"), second: dict(status="Waiting",
                 requiresConfirmation=True, confirmationText="Continue?")}
        for msg in task_updates({}, tasks, False):
            self.store.append(msg, task_id=msg["taskId"])
        for msg in task_updates(tasks, {first: tasks[first]}, False):
            self.store.append(msg, task_id=msg["taskId"])
        self.store.append(dict(author=self.tag, text="Unscoped", taskId="two"))
        packet = self.store.read(0)
        project_messages(packet, locale="zh-Hans")
        self.assertEqual([(m.get("taskId"),m["text"]) for m in packet["messages"]], [
            ("one","Running"), ("two","Continue?"), ("two","Ended"), (None,"Unscoped")])

    def test_projection_keeps_user_and_question_only(self):
        self.store.append(dict(author="You", threadId=self.tag, text="修复登录"))
        self.activity.tool("apply_patch")
        self.activity.tool("apply_patch")
        self.activity.tool("unknown")
        self.activity.reply("正在验证登录。细节" * 1000)
        self.activity.reply("已检查 `test.py`。你希望用哪种颜色？")
        packet = self.store.read(0)
        before = packet["cursor"]
        project_messages(packet, locale="zh-Hans")
        messages = packet["messages"]
        self.assertEqual(before, packet["cursor"])
        self.assertEqual([m["text"] for m in messages if m["text"]], ["修复登录", "你希望用哪种颜色？"])
        self.assertTrue(messages[-1]["requiresConfirmation"])
        self.assertEqual(messages[1]["activity"]["action"], "edit")
        self.assertEqual(messages[2]["activity"]["detail"], "登录 · 正在验证")
        self.assertNotIn("细节", str(packet))
        self.assertNotIn("test.py", str(packet))

    def test_legacy_and_manual_mailbox(self):
        self.store.append(dict(author=self.tag, text="old body", clientId="codex-1-0"))
        self.store.append(dict(author=self.tag, text="manual", activity=dict(action="edit")))
        packet = self.store.read(0)
        project_messages(packet)
        self.assertEqual([m["text"] for m in packet["messages"]], ["", "manual"])
        self.assertNotIn("activity", packet["messages"][1])

    def test_ordinary_lists_and_sensitive_questions(self):
        for example in ("计划：\n1. 检查\n2. 实现", "请选择：\n1. A\n3. B",
                        "请选择密码：\n1. A\n2. B", "Which?\n1. A\n2. B\nMore context"):
            self.assertIsNone(listed_question(example))
        self.assertIsNone(question("Please enter your password?"))
        self.assertIsNone(question("请确认 " + "内容"*180 + "？"))

    def test_failed_delivery_allows_retry_and_expiry(self):
        follow = Followup(self.store, self.tag)
        self.assertTrue(follow.offer("Pick a color:\nA. Blue\nB. Pink"))
        data = dict(key=next(iter(follow.pending())), threadId=self.tag, selected=["green"])
        def offline(_):
            raise ChatError(503, "offline")
        with self.assertRaises(ChatError):
            follow.answer(data, offline)
        replies = []
        follow.answer(data, replies.append)
        self.assertEqual(replies[0]["text"], "green")
        with self.assertRaises(ChatError):
            follow.answer(data, replies.append)
        self.assertEqual(len(replies), 1)
        follow.offer("请选择：\n1. 蓝色\n2. 绿色")
        follow.sent("another-message")
        self.assertFalse(follow.pending())
