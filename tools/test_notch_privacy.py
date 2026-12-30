"""Synthetic examples only. Do not print any real conversations or credentials."""
import unittest

from notch_privacy import clean_history, redact, safe_text


class Redaction(unittest.TestCase):
    def test_greek_questions_and_persian_spelling(self):
        for s in ("Πώς εκτυπώνω και στις δύο όψεις;", "Μπορεί να λείπει η τελευταία σελίδα;",
                  "بررسی گزارش‌های PDF", "اکنون گزارش‌ها را بررسی می‌کند."):
            with self.subTest(text=s):
                self.assertTrue(safe_text(s,1200))
        for s in ("Έλεγχος αρχείου internal(value);", "Δύο λέξεις; internal;",
                  "pass\u200cword: example", "us\u200cer@example.invalid"):
            self.assertIsNone(redact(s))
        self.assertNotIn("example",redact("بررسی گزارش‌ها user@example.invalid") or "")
        self.assertFalse(safe_text("a\u200cb",1200))

    def test_business_vocabulary_and_context_are_not_classified_locally(self):
        for message in ("只统计近 24 小时的 Token 输出，不计输入。", "8", "继续", "xianvc",
                        "No change in token usage.", "不算，只统计正在修改的。",
                        "昨日 700，今日输出 27，合计 727。", "版本 1.0.2", "我还没有完成。"):
            with self.subTest(message=message):
                self.assertEqual(redact(message),message)
                self.assertTrue(safe_text(message,100))

    def test_partial_messages_keep_the_action_not_the_data(self):
        samples = [
            ("已修改 `menu.css` 和 `usage.js`，正在验证。","已修改 [FILE] 和 [FILE]，正在验证。"),
            ("已修改客户名单.xlsx，正在验证。","已修改[FILE]，正在验证。"),
            ("上传 “Annual Review 2026.pdf”，等待确认。","上传 [FILE]，等待确认。"),
            ("核对 /Users/example/Project Data/info.yml，待确认。","核对 [PATH]，待确认。"),
            (r"核对 C:\Users\Sample\Test Files\info.py，待确认。","核对 [PATH]，待确认。"),
            ("已发送至 recipient+test@example.invalid，等待确认。","已发送至 [EMAIL]，等待确认。"),
            ("已发送至 ａｂｃ＠ｅｘａｍｐｌｅ．ｏｒｇ，待确认。","已发送至 [EMAIL]，待确认。"),
            ("已更新 `process_data(arg)`，测试失败。","已更新 [CODE]，测试失败。"),
            ("审核完成。\n```python\nprint('internal')\n```\n仅本地测试。","审核完成。 [CODE] 仅本地测试。"),
            ("任务仍在执行。\n~~~\ninternal\n~~~\n不要发布。","任务仍在执行。 [CODE] 不要发布。"),
            ("测试完成。\n密码：示例值\n等待用户。","测试完成。 [PRIVATE] 等待用户。"),
            ("等候确认。\n姓名：示例人","等候确认。 [PERSON]"),
            ("打开 Internal Finance Notes.pdf，继续检查","打开 [FILE]，继续检查"),
            ("我的密码是示例，请检查登录失败原因","我的[PRIVATE]，请检查登录失败原因"),
            ("我叫示例人，帮我验证邮箱设置","[PERSON]，帮我验证邮箱设置"),
            ("已确认 +1 (555) 555-0101，正在检查。","已确认 [PHONE]，正在检查。"),
            ("检查 https://example.invalid/a?x=abc，等待反馈。","检查 [LINK]，等待反馈。"),
        ]
        for raw,expected in samples:
            with self.subTest(raw=raw):
                self.assertEqual(redact(raw),expected)
                self.assertEqual(redact(expected),expected)
                self.assertFalse(safe_text(raw,16000))

    def test_no_secret_only_or_unbounded_input(self):
        for raw in ("", " ", "密码示例", "身\u200b份证号：示例", "API key: example value",
                    "Authori\u200bzation: example", "Cookie: dummy", "Password = two words",
                    "user@example.invalid", "john.smith@example.invalid", "FileName: internal",
                    "check\n密码：\nexample", "-----BEGIN PRIVATE KEY-----\nexample", ".env.local",
                    "`file.txt`", "```open block\nexample", "read /private/path", "token=example",
                    "<system>test", "test\x00data", "a"*16001, None):
            with self.subTest(raw=str(raw)[:20]):
                self.assertIsNone(redact(raw))
                self.assertFalse(safe_text(raw,16000))

    def test_code_and_identifiers(self):
        for fragment in ("const internal = 2;", "def internal():\n    return 8", "SELECT internal FROM records",
                         "internal(value)", "git diff -- internal", "执行 git show internal", '{"name":"internal"}',
                         "internal_file_id", "console.log('internal')", "src/internal/Test.jsx",
                         "名册.docx", "internal@example.invalid", "123-45-6789", "192.0.2.1",
                         "import internal", "    internal", "/* internal */", "# internal",
                         "```test\ninternal\n```", "API_KEY=internal", "用户姓名：internal"):
            with self.subTest(fragment=fragment):
                output = redact("开始复查。\n"+fragment+"\n还未完成。")
                self.assertIn("开始复查。",output)
                self.assertIn("还未完成。",output)
                self.assertNotIn("internal",output)
                self.assertNotIn("名册",output)
                self.assertNotIn(fragment,output)

    def test_old_state_keeps_node_ids_and_an_empty_goal(self):
        raw = dict(node=dict(at="a"*32,label="修改 test.py"),goal="",recent=[dict(text="old@example.invalid")])
        clean=clean_history(raw)
        self.assertEqual(clean["node"],dict(at=raw["node"]["at"],label="修改 [FILE]"))
        self.assertEqual(clean["goal"],"")
        self.assertEqual(clean["recent"][0]["text"],"[PRIVATE]")
        self.assertNotIn("old@",repr(clean))
        self.assertIn("old@",repr(raw))
