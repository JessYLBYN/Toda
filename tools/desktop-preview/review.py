"""Produce offline UI snapshots through the same transitions as the live progress service."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from notch_workflow import apply, bind_plan, initial, project

plan = [
    ("筛选首页卡片 安排入场动画", "确定首页中需要加入入场动画的卡片。"),
    ("测量首页卡片 入场总耗时", "记录第一张和最后一张卡片出现的时间。"),
    ("让首页卡片 到位前减速", "让卡片接近终点时逐渐减速。"),
    ("让首页卡片 逐张淡入", "为首页卡片接入逐张浮现的入场动画。"),
    ("回放检查 末张卡片延迟", "回放后发现最后一张卡片出现得偏晚。"),
    ("缩短首页卡片 入场间隔", "把卡片依次出现的间隔从 80 毫秒缩短到 40 毫秒。"),
    ("窄屏下检查 卡片是否截断", "在窄屏确认最后一张卡片能完整显示。"),
    ("多卡片入场 排查画面掉帧", "检查多张卡片同时运动时的流畅度。"),
    ("对比录屏 核对入场节奏", "对比调整前后的录屏，确认卡片的入场节奏。"),
    ("整理首页动画 供用户预览", "整理可供确认的预览和改动说明。"),
]
stages = [dict(label=label, detail=detail) for label,detail in plan]
state = initial()
bind_plan(state, (6, [s["label"] for s in stages]))
origin, first, second = [n["at"] for n in state["past"][-3:]]
frames = []


def show(title, description):
    frames.append(dict(title=title, description=description, progress=project(state, stages)))


def act(action, label, detail, *affected):
    global state
    event = dict(id=str(len(state["facts"])+1), text=detail,
                 role="user" if action=="resume" else "assistant",
                 kind="question" if action=="wait" else "message")
    result = dict(id=event["id"], effect="branch_"+action, relation="support",
                  label=label, detail=detail, quote=detail, affected=list(affected),
                  target=origin if action=="open" else state["branch"]["id"])
    state,_ = apply(state, [event], [result], lambda s,n: 0 < len(s) <= n)


show("主线", "正在调整卡片入场节奏。用户问起旧版缓动，主线仍停在原处。")
act("open", "对比缓动曲线 排查尾帧延迟", "正在对比两版缓动曲线，检查尾帧延迟是否来自减速段。")
show("补查", "从「让首页卡片 到位前减速」分出支线。「缩短首页卡片 入场间隔」暂停，虚线指向返回位置。")
act("wait", "等你选定 卡片缓动版本", "复核时要沿用旧版缓动，还是以新版曲线为准？")
show("等待确认", "正在等用户选定参考版本。悬停在小队长上可以查看问题。")
act("resume", "按你的选择 改用新版缓动", "用户选定新版曲线，继续检查它会影响哪些步骤。")
act("rework", "更换缓动后 复核卡片尾帧", "新版曲线改变了动画时长，需要复核动画接入和尾帧。", first, second)
show("局部复核", "只有「让首页卡片 逐张淡入」和「回放检查 末张卡片延迟」需要复核。向上滚动可查看原节点。")
act("verified", "新版缓动生效 尾帧待核对", "已验证动画使用新版曲线，仍需检查最后一张卡片。", first)
show("复核一项", "已复核第一项。主线继续暂停，直到第二项也通过。")
act("verified", "回放确认 末张卡片完整", "新版缓动已接入，最后一张卡片完整显示，可以继续调整节奏。", second)
show("返回主线", "分支已收起。悬停在带双圈的「让首页卡片 到位前减速」上，可以查看补查结论。")
print(json.dumps(frames, ensure_ascii=False))
