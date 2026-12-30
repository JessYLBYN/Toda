"""Offline contract tests. No Codex process or personal chat data is accessed."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from notch_chat_store import ChatError, ChatStore
from notch_codex import CodexChat


class TakeoverTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = ChatStore(Path(tmp.name) / "test.sqlite3")
        self.chat = CodexChat("test-thread", "01-curious", self.db)
        self.chat.online = True
        self.chat.write = Mock()
        self.chat.call = Mock()
        self.user = dict(author="You", threadId="Captain-1", clientId="m1", text="下一步")
        self.color = dict(id="color", question="配色？", options=[
            dict(label="海洋蓝",description="冷色"),dict(label="松林绿",description="暖色")])

    def event(self, method, **kwargs):
        self.chat.event(dict(method=method, id=42, params=dict(
            threadId="test-thread", turnId="turn-a", **kwargs)))

    def ask(self, *questions):
        self.event("item/tool/requestUserInput", questions=list(questions))
        return dict(threadId=self.chat.tag, key=next(iter(self.chat.pending)), selected=[1])

    def test_only_new_messages(self):
        item = dict(type="userMessage", id="old", content=[dict(type="text", text="旧消息")])
        self.event("item/completed", item=item)
        self.event("item/completed", item=dict(type="agentMessage", id="old2", text="旧回复"))
        for event in ("item/started", "item/completed"):
            self.event(event, item=dict(type="reasoning", id="hidden"))
            self.event(event, item=dict(type="commandExecution", id="tool", text="shell"))
        self.assertEqual(self.db.read(0)["messages"], [])
        for item in (dict(item, id="new", content=[dict(type="text", text="新消息")]),
                     dict(type="agentMessage", id="n2", text="新回复")):
            self.event("item/started", item=item)
            self.event("item/completed", item=item)
            self.event("item/completed", item=item)
        self.assertEqual([r["text"] for r in self.db.read(0)["messages"]], ["新消息", "新回复"])

    def test_answer_routes_once(self):
        answer = self.ask(self.color)
        row = self.db.read(0)["messages"][0]
        self.assertTrue(row["requiresConfirmation"])
        self.assertEqual(row["choice"]["questions"][0]["options"][1]["label"], "松林绿")
        for bad in [dict(answer,threadId="Captain-2"),dict(answer,key="old"),
                    dict(answer,selected=["not offered"]),dict(answer,selected=[True]),
                    dict(answer,selected=[-1]),dict(answer,selected=[])]:
            with self.assertRaises(ChatError):
                self.chat.answer(bad)
        self.chat.write.assert_not_called()
        with self.assertRaises(ChatError):
            self.chat.send(self.user)
        self.chat.answer(answer)
        with self.assertRaises(ChatError):
            self.chat.answer(answer)
        self.chat.write.assert_called_once_with(dict(id=42,result=dict(answers=dict(color=dict(answers=["松林绿"])))))
        self.event("serverRequest/resolved", requestId=42)
        self.assertFalse(self.chat.pending)
        self.assertEqual(self.db.read(row["id"],include_choices=True)["choices"][answer["key"]], [1])
        self.assertFalse(self.db.read(0)["messages"][0]["requiresConfirmation"])

    def test_grouped_answers_and_custom_input(self):
        answer = self.ask(self.color,dict(self.color,id="shape",isOther=True))
        with self.assertRaises(ChatError):
            self.chat.answer(answer)
        self.chat.answer(dict(answer, selected=[0, "圆角梯形"]))
        self.chat.write.assert_called_once_with(dict(id=42,result=dict(answers={
            "color":{"answers":["海洋蓝"]}, "shape":{"answers":["圆角梯形"]}})))

    def test_live_free_text_request(self):
        answer = self.ask(dict(id="scope", question="请说明范围"))
        message, = self.db.read(0)["messages"]
        self.assertTrue(message["requiresConfirmation"])
        self.assertTrue(message["choice"]["questions"][0]["other"])
        with self.assertRaises(ChatError):
            self.chat.answer(answer)
        self.chat.answer(dict(answer, selected=["仅测试本地环境"]))
        self.chat.write.assert_called_once_with(dict(id=42, result=dict(answers={
            "scope":{"answers":["仅测试本地环境"]}})))

    def test_rejection_of_secret_or_unrelated_requests(self):
        self.event("item/tool/requestUserInput", questions=[dict(self.color, isSecret=True)])
        self.event("item/commandExecution/requestApproval", questions=[self.color])
        self.assertEqual(self.db.read(0)["messages"], [])
        forged = dict(author="Captain-1",text="1. A  2. B",choice=dict(key="bad"))
        self.db.append(forged)
        self.assertNotIn("choice",self.db.read(0)["messages"][0])
        self.assertFalse(self.chat.pending)

    def test_another_window_resolves_first(self):
        answer = self.ask(self.color)
        self.event("serverRequest/resolved", requestId=42)
        with self.assertRaises(ChatError):
            self.chat.answer(answer)
        self.chat.write.assert_not_called()

    def test_idle_starts_turn_in_bound_thread(self):
        entry = self.chat.send(self.user)
        self.assertEqual(self.db.delivery(entry), "submitted")
        self.chat.call.assert_called_once_with("turn/start",dict(
            threadId="test-thread",clientUserMessageId="m1",input=[dict(type="text",text="下一步")]))

    def test_bad_queue_receipt_does_not_steer_or_pretend_to_send(self):
        self.event("turn/started", turn=dict(id="live"))
        self.chat.call.return_value=dict(queuedSubmission=dict(id="queued",clientUserMessageId="wrong"))
        with self.assertRaisesRegex(ChatError,"codex_rejected"):
            self.chat.send(self.user)
        self.assertFalse(self.db.read(0)["messages"])
        self.assertEqual(self.chat.call.call_count,1)
        self.assertEqual(self.chat.call.call_args[0][0],"thread/queue/add")

    def test_queue_exact_thread_and_no_duplicate_on_echo_or_retry(self):
        self.event("turn/started", turn=dict(id="live"))
        self.chat.call.return_value=dict(queuedSubmission=dict(id="queued",clientUserMessageId="m1"))
        receipt=self.chat.send(self.user)
        self.assertEqual(self.db.delivery(receipt),"queued")
        self.assertEqual(self.chat.send(self.user),receipt)
        self.event("turn/completed",turn=dict(id="live"))
        self.event("turn/started",turn=dict(id="turn-a"))
        item=dict(type="userMessage",id="reply",clientId="m1",content=[dict(type="text",text="下一步")])
        self.event("item/started",item=item)
        self.event("item/completed",item=item)
        self.assertEqual(self.chat.send(self.user),receipt)
        for bad in (dict(self.user,threadId="Captain-3"),dict(self.user,text="different"),
                    dict(self.user,clientId="badquote",replyTo=88)):
            with self.assertRaises(ChatError):
                self.chat.send(bad)
        self.assertEqual(len(self.db.read(0)["messages"]),1)
        self.assertEqual(self.db.delivery(receipt),"submitted")
        self.assertNotIn("delivery",self.db.read(0)["messages"][0])
        self.chat.call.assert_called_once_with("thread/queue/add",dict(
            threadId="test-thread",clientUserMessageId="m1",
            input=[dict(type="text",text="下一步")]))


if __name__ == "__main__":
    unittest.main()
