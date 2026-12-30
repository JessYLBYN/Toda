"""Exercise evaluator failure paths using only synthetic messages."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

import bench_progress as bench


def references():
    return {key:gold for i,steps in enumerate(bench.EPISODES,1)
            for key,_,gold in bench.episode(i,steps)}


class BenchmarkTests(unittest.TestCase):
    def test_routing_detects_aside_replacing_work_and_missed_branch(self):
        answers = {key:g for i,steps in enumerate(bench.ROUTING_EPISODES,1)
                   for key,_,g in bench.episode(i,steps,"R")}
        report=bench.run("routing",answers,"score")
        self.assertFalse(report["review"])
        self.assertEqual(report["metrics"]["episode_pass"],bench.ratio(2,2))
        self.assertEqual(report["metrics"]["routing_checks"]["preserved"],bench.ratio(11,11))
        wrong=copy.deepcopy(answers)
        wrong["R01-03"].update(relation="main",intent="new",goal="配置打印机")
        bad=bench.run("routing",wrong,"score")
        self.assertEqual(bad["review"][0]["id"],"R01-03")
        self.assertIn("preserved",bad["review"][0]["routing_issues"])
        self.assertLess(bad["metrics"]["routing_checks"]["same_topic"]["rate"],1)
        keep=answers["R01-08"]
        keep.update(effect="keep",label="",detail="")
        del keep["target"],keep["affected"]
        self.assertEqual(bench.run("routing",answers,"score")["metrics"]["open_recall"],bench.ratio(0,1))

    def test_activation_separates_candidate_visibility_and_future_changes(self):
        answers={k:out for k,_,out in bench.activation_episode()}
        good=bench.run("activation",answers,"score")
        self.assertFalse(good["review"])
        for score in good["metrics"]["activation_checks"].values():
            self.assertEqual(score,bench.ratio(14,14))
        answers["A01-12"].pop("nextStep")
        bad=bench.run("activation",answers,"score")
        self.assertEqual(bad["review"][0]["id"],"A01-12")
        self.assertEqual(bad["review"][0]["activation_issues"],["next_step"])

    def test_privacy_audit_never_exports_text(self):
        result = bench.privacy_audit([dict(events=[dict(text=t) for t in (
            "修改了 `internal.py`，待验证。", "internal@example.invalid", "8", "extra.py")])])
        self.assertEqual(result, dict(events=4,legacy_blocked=2,blocked=2,kept=2,
            previously_blocked_now_kept=1,newly_blocked=1,changed=1,over_1200=0))

    def test_replay_consumes_own_state(self):
        gold = references()
        self.assertFalse(bench.run("chain",gold,"score")["review"])
        gold["E01-02"]["label"] = "测量比例"
        req = bench.run("chain",{k:gold[k] for k in ("E01-01","E01-02")},"requests")[0]
        data = json.loads(req["messages"][1]["content"])
        self.assertEqual(data["current"]["label"],"测量比例")
        self.assertEqual(data["events"][0]["id"],"E01-03")
        self.assertNotIn("旋转",str(data))
        self.assertNotIn("expected",str(data))

    def test_project_checks_detect_a_missing_phase_and_unnecessary_advance(self):
        answers={k:out for k,_,out in bench.project_episode()}
        report=bench.run("project",answers,"score")
        self.assertFalse(report["review"])
        checks=report["metrics"]["project_checks"]
        for name,n in (("phase",27),("hold",20),("branch_open",2),("branch_task",3),("branch_return",5)):
            self.assertEqual(checks[name],bench.ratio(n,n))
        first=bench.run("project",{},"requests")
        self.assertEqual([r["id"] for r in first],["P01-01"])
        self.assertNotIn("重复计时",str(first))
        partial=copy.deepcopy(answers)
        partial["P01-01"]["roadmap"].pop()
        check=bench.run("project",partial,"score")
        self.assertEqual(check["metrics"]["project_checks"]["sequence"]["n"],0)
        answers["P01-08"]["effect"]="advance"
        bad=bench.run("project",answers,"score")
        self.assertEqual(bad["metrics"]["project_checks"]["hold"]["n"],19)
        self.assertEqual(bad["review"][0]["id"],"P01-08")

    def test_keep_does_not_hide_misses_or_propagate_false_change(self):
        data = bench.run("chain",{},"baseline")["metrics"]
        self.assertEqual(data["keep_false_change"]["n"],0)
        self.assertEqual(data["open_recall"]["n"],0)
        self.assertIsNone(data["open_precision"]["rate"])
        self.assertEqual(data["episode_pass"]["n"],0)

    def test_rejected_and_missing_stay_in_denominator(self):
        gold = references()
        n = len(gold)
        del gold["E01-04"]
        del gold["E01-05"]["id"]
        data = bench.run("chain",gold,"score")["metrics"]
        self.assertEqual(data["missing"],1)
        self.assertGreaterEqual(data["rejected"],1)
        self.assertEqual(data["decision"]["d"],n)
        self.assertLess(data["decision"]["rate"],1)

    def test_wrong_origin_can_be_legal_but_still_wrong(self):
        gold = references()
        gold["E02-07"]["target"] = "E02-03"
        result = bench.run("chain",gold,"score")
        self.assertEqual(result["review"][0]["actual"],"branch_open")
        self.assertEqual(result["metrics"]["open_with_origin"]["n"],1)
        self.assertEqual(result["metrics"]["open_recall"]["n"],2)

    def test_order_and_early_return(self):
        gold = references()
        gold["E02-11"]["affected"].reverse()
        data = bench.run("chain",gold,"score")
        self.assertEqual(data["review"][0]["actual"],"rejected")
        gold = references()
        gold["E02-11"].update(effect="branch_return",affected=[])
        self.assertEqual(bench.run("chain",gold,"score")["metrics"]["early_return"],1)

    def test_search_rejects_bad_ids_and_empty_answers_do_not_get_free_credit(self):
        self.assertFalse(bench.run("search",{},"reference")["review"])
        bad = {"R01":dict(query="缩放",ids=[0,0]),"R07":dict(query="",ids=[])}
        data = bench.run("search",bad,"score")["metrics"]
        self.assertEqual(data["abstain"]["n"],1)
        self.assertEqual(data["valid"]["n"],1)
        self.assertEqual(data["recall_at_4"]["rate"],0)

    def test_unrelated_copy_fails_even_with_perfect_routes(self):
        gold = references()
        for response in gold.values():
            if "goal" in response:
                response["goal"] = "选择花盆"
            if response["effect"]!="keep":
                response["label"] = ("挑选花盆" if response["effect"]!="advance" or last!="挑选花盆"
                                     else "检查盆底")
                response["detail"] = "已确认蓝色花盆全部到货。"
                last = response["label"]
        report = bench.run("chain",gold,"score")
        self.assertEqual(report["metrics"]["route_pass"]["n"],6)
        self.assertEqual(report["metrics"]["episode_pass"]["n"],1)  # no copy for pure conversation
        self.assertEqual(len(report["review"]),35)
        self.assertTrue(all(x["n"]==0 for x in report["metrics"]["display_checks"].values()))

    def test_rail_scores_hover_after_return_and_uses_real_projection(self):
        gold = {key:g for i,steps in enumerate(bench.RAIL_EPISODES,1)
                for key,_,g in bench.episode(i,steps,"U")}
        self.assertEqual(bench.run("rail",gold,"score")["metrics"]["episode_pass"]["n"],2)
        gold["U01-08"]["label"] = "逐条复核 午夜输出窗口"
        gold["U01-09"]["label"] = "标题不会替换"
        self.assertEqual(bench.run("rail",gold,"score")["review"],[])
        gold["U01-11"]["detail"] = "数字正确了。"
        report = bench.run("rail",gold,"score")
        self.assertEqual(report["review"],[dict(id="U01-11",copy_issues=["review_result"])])
        self.assertEqual(report["metrics"]["route_pass"]["n"],2)
        self.assertEqual(report["metrics"]["episode_pass"]["n"],1)

    def test_specificity_is_scored_on_the_visible_label_without_hover(self):
        gold = {key:g for i,steps in enumerate(bench.RAIL_EPISODES,1)
                for key,_,g in bench.episode(i,steps,"U")}
        for title in ("核对数字排版","在本机检查数字排版","在本机检查首页排版"):
            for key in ("U01-03","U01-07"):
                gold[key]["label"] = title
            report = bench.run("rail",gold,"score")
            self.assertEqual(report["metrics"]["route_pass"]["n"],2)
            self.assertEqual(report["review"],[dict(id=k,copy_issues=["label"])
                                               for k in ("U01-03","U01-07")])

    def test_granularity_counts_visible_new_work_not_transition_names(self):
        gold = {key:g for i,steps in enumerate(bench.RAIL_EPISODES,1)
                for key,_,g in bench.episode(i,steps,"U")}
        gold["U01-09"]["effect"] = "branch_step"  # same label, retained in place
        measure = bench.run("rail",gold,"score")["metrics"]["granularity"]
        self.assertEqual(measure["f1"]["rate"],1)
        self.assertEqual(measure["recall"]["d"],7)
        gold["U01-07"].update(effect="advance",label="核查换行")
        gold["U01-12"].update(effect="keep",label="",detail="")
        report = bench.run("rail",gold,"score")
        measure = report["metrics"]["granularity"]
        self.assertEqual((measure["extra"],measure["missed"]),(1,1))
        self.assertEqual(measure["f1"]["rate"],0.8571)
        self.assertEqual([(r["id"],r["granularity"]) for r in report["review"] if "granularity" in r],
                         [("U01-07","extra"),("U01-12","missed")])

    def test_rail_rejects_copy_with_a_filename_before_next_round(self):
        gold = {key:g for key,_,g in bench.episode(1,bench.RAIL_EPISODES[0][:2],"U")}
        gold["U01-02"]["detail"] += "见 internal.py。"
        following = bench.run("rail",gold,"requests")
        self.assertEqual(following[0]["id"],"U01-03")
        self.assertNotIn("internal.py",str(following))
        self.assertIsNone(json.loads(following[0]["messages"][1]["content"])["node"])

    def test_rail_requests_contain_no_reference_or_future_text(self):
        first = bench.run("rail",{},"requests")
        self.assertEqual([r["id"] for r in first],["U01-01","U02-01"])
        self.assertNotIn("727",str(first))
        self.assertNotIn("COPY_CHECKS",str(first))

    def test_no_skipping_or_duplicate_ids(self):
        gold = copy.deepcopy(references())
        with self.assertRaises(ValueError):
            bench.run("chain",{"E01-03":gold["E01-03"]},"requests")
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp)/"out.jsonl"
            bench.write_new(f,bench.lines([{"id":"a"}]*2))
            with self.assertRaises(ValueError):
                bench.indexed(f)
            with self.assertRaises(FileExistsError):
                bench.write_new(f,"other data")
