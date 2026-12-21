"""Local Kaon setup. Model selection and credentials stay in the service."""
import getpass
import http.client
import json
import re
import sys
import time
import warnings

from notch_chat_store import ChatError
from notch_providers import KAON_FALLBACK, MAX_RESPONSE, MODEL_NAME, PROVIDERS, counts, credential_for, invoke, model_for
from notch_stages import PRIVATE, summary_payload, summary_result

PROVIDER = PROVIDERS["kaon"]
MODEL = "TODA_KAON_MODEL"


def catalog(env):
    """None means the catalog was unavailable. An empty list grants no models."""
    key = credential_for("kaon", env)
    if not key:
        raise ValueError("需要 Kaon 推理密钥。")
    conn = http.client.HTTPSConnection(PROVIDER.host, timeout=10)
    try:
        conn.request("GET", "/v1/models", headers={"Authorization": "Bearer " + key})
        response = conn.getresponse()
        if response.status in (401, 403):
            raise PermissionError("Kaon 未授权读取模型目录，请检查新推理密钥及其权限。")
        if response.status != 200:
            return None
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            return None
        result = json.loads(raw)
        rows = result.get("data") if isinstance(result, dict) else None
        if not isinstance(rows, list):
            return None
        return sorted({row["id"] for row in rows if isinstance(row, dict) and
                       isinstance(row.get("id"), str) and MODEL_NAME.fullmatch(row["id"])})
    except PermissionError:
        raise
    except (ValueError, OSError, http.client.HTTPException, RecursionError):
        return None
    finally:
        conn.close()


def prompt_hidden(label):
    # Do not let getpass fall back to echoed stdin (e.g. an IDE output pane).
    if not sys.stdin.isatty():
        raise ValueError("请在本机交互式终端运行，以便隐藏输入推理密钥。")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(label).strip()
        except (getpass.GetPassWarning, EOFError, OSError):
            raise ValueError("终端无法隐藏输入，已取消。") from None


def configure(env):
    """Set values in a private dict, never in the process or any child environment."""
    if not env.get(PROVIDER.credential):
        env[PROVIDER.credential] = prompt_hidden("Kaon 新推理密钥（隐藏输入，仅本次运行）> ")
    if not credential_for("kaon", env):
        raise ValueError("请使用有效的 Kaon 推理密钥，不能使用管理凭据。")
    model = model_for("kaon", env)
    if not model:
        raise ValueError("请检查 TODA_KAON_MODEL。")
    if MODEL not in env:
        items = catalog(env)
        if items is not None and model not in items:
            if KAON_FALLBACK not in items:
                raise PermissionError("Kaon 目录中没有可用的主模型或备用模型，请检查模型授权。")
            model = env[MODEL] = KAON_FALLBACK
        if items is None:
            print("暂时无法核对模型目录，保留默认模型。")
    print("本次进度摘要模型", model)


def run_sample(env):
    """One explicitly requested inference, without loading a task or a chat store."""
    steps = ["检查任务列表布局", "把卡片间距从 16 像素调整为 12 像素", "核对窄屏显示效果"]
    payload = summary_payload("kaon", model_for("kaon", env), "zh-Hans", steps)
    start = time.monotonic()
    try:
        result = invoke(PROVIDER, credential_for("kaon", env), payload, timeout=12)
        stages = summary_result("kaon", result, len(steps))
    except ChatError as error:
        msg = {"model_auth": "请检查推理密钥或模型授权。", "model_credit": "余额不足。",
               "model_limit": "当前请求被限流。", "model_rejected": "请核对模型名和接口。"}
        raise ValueError("Kaon 自测失败。" + msg.get(error.code, "暂时无法获得响应。")) from None
    except (ValueError, KeyError, IndexError, TypeError, AttributeError, RecursionError):
        raise ValueError("Kaon 自测失败。返回的进度格式不符合要求。") from None
    for stage in stages:
        for value in stage.values():
            if (PRIVATE.search(value) or not re.search(r"[\u4e00-\u9fff]", value)
                    or not value.isprintable()):
                raise ValueError("Kaon 自测失败。请检查摘要语言或内容。")
    if re.findall(r"\d+", stages[1]["detail"]) != ["16", "12"]:
        raise ValueError("Kaon 自测失败。间距调整前后的数值没有正确保留。")
    print(f"自测通过，耗时 {time.monotonic() - start:.2f} 秒")
    for step, stage in zip(steps, stages):
        print(step, "→", stage["label"], "·", stage["detail"])
    usage = counts("kaon", result)
    if usage:
        print("Token 输入", usage["input"], "输出", usage["output"])
