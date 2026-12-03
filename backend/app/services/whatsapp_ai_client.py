"""Z.AI / OpenAI-compatible client for WhatsApp inbox analysis.

Default free pack (Z.AI):
  - Text:   glm-4.5-flash   (FREE)
  - Vision: glm-4.6v-flash  (FREE image/OCR reading)
  - Voice:  browser (FREE client STT) or glm-asr-2512 (Z.AI ASR)
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Optional

ZAI_BASE = "https://api.z.ai/api/paas/v4"

PROVIDER_PRESETS: dict[str, dict[str, Any]] = {
    "zai": {
        "label": "Z.AI (GLM Flash — Free)",
        "base_url": ZAI_BASE,
        "model": "glm-4.5-flash",
        "vision_model": "glm-4.6v-flash",
        "stt_model": "browser",
        "stt_options": ["browser", "glm-asr-2512"],
    },
    "openai": {
        "label": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "vision_model": "gpt-4o-mini",
        "stt_model": "whisper-1",
        "stt_options": ["whisper-1"],
    },
    "gemini": {
        "label": "Gemini",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "model": "gemini-2.0-flash",
        "vision_model": "gemini-2.0-flash",
        "stt_model": "browser",
        "stt_options": ["browser"],
    },
    "anthropic": {
        "label": "Anthropic",
        "base_url": "https://api.anthropic.com/v1",
        "model": "claude-3-5-haiku-latest",
        "vision_model": "claude-3-5-haiku-latest",
        "stt_model": "browser",
        "stt_options": ["browser"],
    },
    "local": {
        "label": "Local / custom",
        "base_url": "http://127.0.0.1:11434/v1",
        "model": "llama3.2",
        "vision_model": "llava",
        "stt_model": "browser",
        "stt_options": ["browser"],
    },
}


def resolve_base_url(provider: str, override: Optional[str] = None) -> str:
    if override and override.strip():
        return override.strip().rstrip("/")
    preset = PROVIDER_PRESETS.get(provider) or PROVIDER_PRESETS["zai"]
    return str(preset["base_url"]).rstrip("/")


def _http_json(
    method: str,
    url: str,
    *,
    headers: dict[str, str],
    body: Optional[dict[str, Any]] = None,
    timeout: int = 60,
    retries: int = 3,
) -> dict[str, Any]:
    import time

    data = None
    req_headers = dict(headers)
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")
    last_err: Optional[Exception] = None
    for attempt in range(max(1, retries)):
        req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")[:800]
            last_err = RuntimeError(f"HTTP {e.code}: {err_body}")
            # Z.AI free pack often returns 429 / temporary overload
            if e.code in (429, 500, 502, 503, 504) and attempt + 1 < retries:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise last_err from e
        except urllib.error.URLError as e:
            last_err = RuntimeError(f"Network error: {e.reason}")
            if attempt + 1 < retries:
                time.sleep(1.2 * (attempt + 1))
                continue
            raise last_err from e
    raise last_err or RuntimeError("HTTP request failed")


def chat_complete(
    *,
    api_key: str,
    provider: str = "zai",
    model: str = "glm-4.5-flash",
    messages: list[dict[str, Any]],
    max_tokens: int = 1024,
    temperature: float = 0.2,
    base_url: Optional[str] = None,
) -> str:
    base = resolve_base_url(provider, base_url)
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    # Z.AI Flash works best without forced thinking for classification
    if provider == "zai":
        payload["thinking"] = {"type": "disabled"}

    out = _http_json(
        "POST",
        f"{base}/chat/completions",
        headers={"Authorization": f"Bearer {api_key}", "Accept-Language": "en-US,en"},
        body=payload,
    )
    choices = out.get("choices") or []
    if not choices:
        raise RuntimeError(f"Empty AI response: {json.dumps(out)[:400]}")
    msg = choices[0].get("message") or {}
    content = msg.get("content")
    if isinstance(content, list):
        parts = [p.get("text", "") for p in content if isinstance(p, dict)]
        return "\n".join(parts).strip()
    return str(content or "").strip()


def analyze_image(
    *,
    api_key: str,
    image_url_or_data: str,
    prompt: str,
    provider: str = "zai",
    vision_model: str = "glm-4.6v-flash",
    max_tokens: int = 1024,
    base_url: Optional[str] = None,
) -> str:
    """Vision OCR — default Z.AI free glm-4.6v-flash (OpenAI-compatible endpoint)."""
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "image_url", "image_url": {"url": image_url_or_data}},
                {"type": "text", "text": prompt},
            ],
        }
    ]
    return chat_complete(
        api_key=api_key,
        provider=provider,
        model=vision_model or "glm-4.6v-flash",
        messages=messages,
        max_tokens=max_tokens,
        base_url=base_url,
    )


def transcribe_audio_zai(
    *,
    api_key: str,
    file_bytes: bytes,
    filename: str = "audio.wav",
    model: str = "glm-asr-2512",
    base_url: Optional[str] = None,
) -> str:
    """Z.AI speech-to-text (glm-asr-2512). Not free — low cost."""
    import uuid as _uuid

    boundary = f"----MalwaBoundary{_uuid.uuid4().hex}"
    base = resolve_base_url("zai", base_url)
    disposition = f'form-data; name="file"; filename="{filename}"'
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n{model}\r\n".encode(),
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"stream\"\r\n\r\nfalse\r\n".encode(),
        f"--{boundary}\r\nContent-Disposition: {disposition}\r\nContent-Type: application/octet-stream\r\n\r\n".encode(),
        file_bytes,
        f"\r\n--{boundary}--\r\n".encode(),
    ]
    body = b"".join(parts)
    req = urllib.request.Request(
        f"{base}/audio/transcriptions",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Accept-Language": "en-US,en",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            out = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")[:800]
        raise RuntimeError(f"STT HTTP {e.code}: {err_body}") from e
    return str(out.get("text") or out.get("content") or "").strip()


def test_connection(
    *,
    api_key: str,
    provider: str = "zai",
    model: str = "glm-4.5-flash",
    base_url: Optional[str] = None,
) -> dict[str, Any]:
    text = chat_complete(
        api_key=api_key,
        provider=provider,
        model=model,
        messages=[
            {
                "role": "user",
                "content": "Reply with exactly: OK. You are Malwa CRM WhatsApp AI.",
            }
        ],
        max_tokens=32,
        temperature=0,
        base_url=base_url,
    )
    return {"ok": True, "provider": provider, "model": model, "reply": text[:200]}
