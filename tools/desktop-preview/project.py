"""Offline solo-project replay. Only public stage data and synthetic messages go to the page."""
import json
import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from bench_progress_cases import project_episode
from notch_privacy import safe_text
from notch_workflow import initial, apply, project

frames=[]
state=initial()
for _,event,decision in project_episode():
    state,_=apply(state,[event],[decision],safe_text)
    rail=project(state)
    if rail:
        frames.append(dict(progress=rail, description=event["text"], role=event["role"]))
print(json.dumps(frames,ensure_ascii=False))
