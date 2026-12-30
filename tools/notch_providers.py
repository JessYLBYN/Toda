"""Opt-in plan summaries using fixed inference hosts. No agent logs or browser keys."""
import hashlib
import http.client
import json
import os
import re
import time
from typing import NamedTuple

from notch_chat_store import ChatError


class Provider(NamedTuple):
    name: str
    host: str
    path: str
    credential: str
    model: str


PROVIDERS = {
    "qwen": Provider("Qwen", "dashscope.aliyuncs.com", "/compatible-mode/v1/chat/completions",
                     "DASHSCOPE_API_KEY", "qwen-plus"),
    "kimi": Provider("Kimi", "api.moonshot.cn", "/v1/chat/completions", "MOONSHOT_API_KEY", "kimi-k3.1-pro"),
    "deepseek": Provider("DeepSeek", "api.deepseek.com", "/chat/completions", "DEEPSEEK_API_KEY", "deepseek-flash"),
    "grok": Provider("Grok", "api.x.ai", "/v1/responses", "XAI_API_KEY", "grok-4.7"),
    "kaon": Provider("Kaon Router", "kaon-router.kaonai.com", "/v1/chat/completions",
                     "TODA_KAON_API_KEY", "kaon/gemini-3.1-flash-lite"),
}
# The fallback belongs to the same router and uses the same inference grant.
KAON_FALLBACK = "kaon/claude-haiku-4-5-20251001"
MAX_RESPONSE = 2 * 1024 * 1024
MODEL_NAME = re.compile(r"(?!sk-|.*(?:sk-kaon-|kaon_pat_))[A-Za-z0-9][A-Za-z0-9._:/-]{0,95}", re.I)


def valid_inference_key(value):
    return bool(re.fullmatch(r"sk-kaon-[A-Za-z0-9_-]{16,256}", value))


def credential_for(key, env):
    value = env.get(PROVIDERS[key].credential, "").strip()
    if key == "kaon" and not valid_inference_key(value):
        return ""
    if key != "kaon" and value.startswith(("sk-kaon-", "kaon_pat_")):
        return ""
    return value


def model_for(key, env):
    model = env.get("TODA_" + key.upper() + "_MODEL", PROVIDERS[key].model)
    return model if MODEL_NAME.fullmatch(model) else None


def summary_models(key, env):
    primary = model_for(key, env)
    if not primary:
        return ()
    if key == "kaon" and primary != KAON_FALLBACK:
        return primary, KAON_FALLBACK
    return (primary,)


def search_models(key, env):
    """A separate retrieval role on the same authorized provider."""
    name = env.get("TODA_"+key.upper()+"_SEARCH_MODEL")
    if name is None:
        return summary_models(key, env)
    if not MODEL_NAME.fullmatch(name):
        return ()
    if key=="kaon" and name!=KAON_FALLBACK:
        return name, KAON_FALLBACK
    return (name,)


def call_key(key, response_id):
    return hashlib.sha256((key + ":" + response_id).encode()).hexdigest()


def describe(env):
    return [dict(id=k, name=p.name, model=model_for(k, env), variable=p.credential,
                 configured=bool(credential_for(k, env)))
            for k, p in PROVIDERS.items()]


def invoke(provider, secret, payload, *, timeout=90):
    if provider == PROVIDERS["kaon"] and not valid_inference_key(secret):
        raise ChatError(403, "model_auth")
    # HTTPSConnection verifies the host and never follows redirects with credentials.
    conn = http.client.HTTPSConnection(provider.host, timeout=timeout)
    try:
        conn.request("POST", provider.path, body=json.dumps(payload).encode(),
                     headers={"Authorization": "Bearer " + secret, "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            reason = {401: "model_auth", 403: "model_auth", 402: "model_credit", 429: "model_limit",
                      400: "model_rejected", 404: "model_rejected", 422: "model_rejected"}
            raise ChatError(502, reason.get(response.status, "model_unavailable"))
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise ChatError(502, "model_unavailable")
        return json.loads(raw)
    except (OSError, http.client.HTTPException, ValueError, RecursionError):
        raise ChatError(502, "model_unavailable") from None
    finally:
        conn.close()


def request_body(key, model, messages):
    if key == "grok":
        return dict(model=model, input=messages, store=False, max_output_tokens=2048, stream=False)
    payload = dict(model=model, messages=messages, max_tokens=2048, stream=False)
    if key == "qwen":
        payload["enable_thinking"] = False
    if key == "deepseek":
        payload["thinking"] = {"type": "disabled"}
    return payload


def answer(key, result):
    if key == "grok":
        text = "\n".join(part["text"] for item in result["output"]
                         if item.get("type") == "message" and item.get("role") == "assistant"
                         for part in item["content"] if part.get("type") == "output_text")
        limited = result.get("status") == "incomplete"
    else:
        choice = result["choices"][0]
        text = choice["message"]["content"]
        limited = choice.get("finish_reason") == "length"
    if not isinstance(text, str) or not text.strip() or len(text) > 65536:
        raise ValueError()
    return text.strip(), limited


def counts(key, result):
    usage = result.get("usage")
    if not isinstance(usage, dict):
        return
    fields = ("input_tokens", "output_tokens") if key == "grok" else ("prompt_tokens", "completion_tokens")
    incoming, outgoing = (usage.get(field) for field in fields)
    # Cached and reasoning tokens are breakdowns, not additional completions.
    if any(type(n) is not int or n < 0 for n in (incoming, outgoing)):
        return
    total = incoming + outgoing
    reported = usage.get("total_tokens", total)
    if type(reported) is int and reported == total and 0 < total < 2**53:
        return dict(input=incoming, output=outgoing)


def record_usage(config, key, model, client_id, result, usage):
    response_id = result.get("id")
    if not isinstance(response_id, str) or not response_id:
        response_id = client_id
    ident = call_key(key, response_id)
    path = config.path.parent / (key + ".jsonl")
    line = json.dumps(dict(timestamp=time.time(), key=ident, model=model, **usage)) + "\n"
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), "ab") as stream:
        stream.write(line.encode())
