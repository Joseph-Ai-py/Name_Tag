from __future__ import annotations

import json
import os
import re
import base64
import time
from pathlib import Path
from typing import Any, Type

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel

from backend.prompts.nametag_prompts import SYSTEM_PROMPT

load_dotenv(Path(__file__).resolve().parents[2] / "backend" / ".env")

TEXT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview").strip() or "gemini-3-flash-preview"
IMAGE_MODEL = os.getenv("GEMINI_IMAGE_MODEL", "gemini-3.1-flash-image-preview").strip() or "gemini-3.1-flash-image-preview"
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_IMAGE_API_KEY = os.getenv("GEMINI_IMAGE_API_KEY", "").strip()


def parse_ai_response(raw_text: str) -> dict[str, Any]:
    cleaned = re.sub(r"```(?:json)?\s*", "", raw_text, flags=re.IGNORECASE).replace("```", "").strip()
    try:
        payload = json.loads(cleaned)
        if not isinstance(payload, dict):
            raise ValueError("AI 응답 JSON의 최상위 값은 객체여야 합니다.")
        return payload
    except json.JSONDecodeError:
        # Find one complete object while respecting quoted braces and escapes.
        start = cleaned.find("{")
        if start < 0:
            raise ValueError(f"AI 응답에서 JSON 객체를 찾을 수 없습니다: {raw_text[:200]}")
        depth = 0
        in_string = False
        escaped = False
        for index in range(start, len(cleaned)):
            char = cleaned[index]
            if in_string:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    in_string = False
                continue
            if char == '"':
                in_string = True
            elif char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    payload = json.loads(cleaned[start:index + 1])
                    if not isinstance(payload, dict):
                        raise ValueError("AI 응답 JSON의 최상위 값은 객체여야 합니다.")
                    return payload
        raise ValueError("AI 응답 JSON 객체가 닫히지 않았습니다.")


class GeminiRequestError(RuntimeError):
    """Redacted provider failure with stable retry metadata for API callers."""

    def __init__(
        self, category: str, status_code: int | None, retryable: bool
    ) -> None:
        self.category = category
        self.status_code = status_code
        self.retryable = retryable
        status = f" HTTP {status_code}" if status_code is not None else ""
        super().__init__(
            f"Gemini request failed: {category}{status}; "
            f"retryable={'true' if retryable else 'false'}."
        )


_STATUS_NAMES = {
    "invalid_argument": 400,
    "unauthenticated": 401,
    "permission_denied": 403,
    "not_found": 404,
    "resource_exhausted": 429,
    "internal": 500,
    "unavailable": 503,
    "deadline_exceeded": 504,
    "too_many_requests": 429,
}


def _status_code(exc: Exception) -> int | None:
    for attribute in ("status_code", "code", "status"):
        value = getattr(exc, attribute, None)
        if isinstance(value, int) and not isinstance(value, bool):
            return value
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.isdigit():
                return int(stripped)
            normalized = stripped.casefold().replace(" ", "_")
            mapped = _STATUS_NAMES.get(normalized)
            if mapped is not None:
                return mapped
            match = re.match(r"^(408|429|[45]\d{2})(?:\b|$)", stripped)
            if match:
                return int(match.group(1))
    match = re.search(
        r"\b(?:status(?:_code)?|http)\s*[:=]?\s*([45]\d{2})\b",
        str(exc),
        re.IGNORECASE,
    )
    if match:
        return int(match.group(1))
    return None


def _error_category(exc: Exception, status: int | None) -> str:
    if status == 429:
        return "rate_limited"
    if status in {408, 504} or isinstance(exc, TimeoutError) or "timeout" in type(exc).__name__.casefold():
        return "timeout"
    if status is not None and 500 <= status <= 599:
        return "provider_unavailable"
    if status == 400:
        return "invalid_request"
    if status == 401:
        return "authentication_failed"
    if status == 403:
        return "permission_denied"
    if status == 404:
        return "resource_not_found"
    if isinstance(exc, ConnectionError) or "connection" in type(exc).__name__.casefold():
        return "connection_error"
    if isinstance(exc, (ValueError, TypeError)):
        return "invalid_response"
    return "provider_error"


def _is_retryable(exc: Exception) -> bool:
    status = _status_code(exc)
    return (
        status == 408
        or status == 429
        or status is not None and 500 <= status <= 599
        or isinstance(exc, (TimeoutError, ConnectionError))
        or any(word in type(exc).__name__.casefold() for word in ("timeout", "connection"))
    )


def _safe_gemini_error(exc: Exception) -> GeminiRequestError:
    status = _status_code(exc)
    retryable = _is_retryable(exc)
    return GeminiRequestError(_error_category(exc, status), status, retryable)


def _create_gemini_client(api_key: str):
    try:
        return genai.Client(api_key=api_key)
    except Exception as exc:
        raise _safe_gemini_error(exc) from None


# -----------------------------------------------------------------------------
# Pydantic 스키마를 강제하여 완벽한 JSON을 받아내는 함수
def request_gemini_with_schema(
    prompt: str,
    schema: Type[BaseModel],
    max_retries: int = 6,
    *,
    system_instruction: str | None = None,
) -> dict[str, Any]:
    """
    AI에게 Pydantic 스키마(도면)를 전달하여, 무조건 해당 형태의 JSON만 반환하도록 강제합니다.
    - 데이터 누락 및 껍질 파괴(Flattening) 원천 차단
    """
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY가 설정되지 않았습니다.")

    client = _create_gemini_client(GEMINI_API_KEY)
    
    # 스키마 강제 설정 (JSON 강제 + Pydantic 도면 주입)
    config = types.GenerateContentConfig(
        system_instruction=system_instruction or SYSTEM_PROMPT,
        temperature=1.0,
        response_mime_type="application/json",
        response_schema=schema,
    )

    attempt = 0
    while True:
        try:
            response = client.models.generate_content(
                model=TEXT_MODEL,
                contents=prompt,
                config=config,
            )
            
            # API가 스키마에 맞춘 완벽한 JSON 문자열을 보장하므로, 정규식 파싱(parse_ai_response) 없이 바로 변환
            response_text = response.text
            if response_text:
                payload = json.loads(response_text)
            elif getattr(response, "parsed", None) is not None:
                parsed = response.parsed
                if isinstance(parsed, BaseModel):
                    payload = parsed.model_dump(mode="json")
                elif isinstance(parsed, dict):
                    payload = parsed
                else:
                    raise TypeError("Gemini parsed response must be a Pydantic model or dict")
            else:
                raise ValueError("AI가 빈 응답을 반환했습니다.")

            # Validate the provider output locally too; this gives callers one stable dict contract.
            validated = schema.model_validate(payload)
            return validated.model_dump(mode="json")

        except Exception as exc:
            if _is_retryable(exc) and attempt < max_retries:
                attempt += 1
                time.sleep(10 + attempt * 5)
                continue
            raise _safe_gemini_error(exc) from None


def request_gemini_text(
    prompt: str,
    max_retries: int = 10,
    *,
    system_instruction: str | None = None,
    timeout_seconds: float = 600,
) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY가 설정되지 않았습니다.")

    client = _create_gemini_client(GEMINI_API_KEY)

    generation_config = {
        'temperature': 1,
        'max_output_tokens': 65536,
        'top_p': 0.95,
        'thinking_level': 'high', 
    }

    attempt = 0
    while True:
        try:
            interaction = client.interactions.create(
                model=TEXT_MODEL,
                input=prompt,
                system_instruction=system_instruction or SYSTEM_PROMPT,
                generation_config=generation_config,
                timeout=timeout_seconds,
            )
            return parse_ai_response(interaction.output_text or "")

        except Exception as exc:
            if _is_retryable(exc) and attempt < max_retries:
                attempt += 1
                time.sleep(90)
                continue
            raise _safe_gemini_error(exc) from None


def request_gemini_image(prompt: str, max_retries: int = 3) -> bytes | None:
    if not GEMINI_IMAGE_API_KEY:
        raise RuntimeError("GEMINI_IMAGE_API_KEY가 설정되지 않았습니다.")

    client = _create_gemini_client(GEMINI_IMAGE_API_KEY)

    generation_config = {
        'response_modalities': ['IMAGE']
    }

    attempt = 0
    while True:
        try:
            interaction = client.interactions.create(
                model=IMAGE_MODEL,
                input=prompt,
                generation_config=generation_config,
            )

            for step in interaction.steps:
                if step.type == 'model_output' and step.content:
                    for part in step.content:
                        if part.type == 'image' and hasattr(part, 'data'):
                            return base64.b64decode(part.data)

            return None

        except Exception as exc:
            if _is_retryable(exc) and attempt < max_retries:
                attempt += 1
                time.sleep(30)
                continue
            raise _safe_gemini_error(exc) from None


def request_gemini_text_with_model(prompt: str, model: str, max_retries: int = 6) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY가 설정되지 않았습니다.")

    client = _create_gemini_client(GEMINI_API_KEY)
    attempt = 0
    while True:
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(system_instruction=SYSTEM_PROMPT),
            )
            return parse_ai_response(response.text or "")
        except Exception as exc:
            if _is_retryable(exc) and attempt < max_retries:
                attempt += 1
                time.sleep(10 + attempt * 5)
                continue
            raise _safe_gemini_error(exc) from None


def _ensure_logs_dir():
    try:
        import pathlib
        p = pathlib.Path("logs")
        p.mkdir(parents=True, exist_ok=True)
        return p
    except Exception:
        return None


def _log_usage(model: str, prompt: str, response_text: str | None, metadata: dict | None = None):
    try:
        p = _ensure_logs_dir()
        if not p:
            return
        import json, time

        entry = {
            "ts": int(time.time()),
            "model": model,
            "prompt_len": len(prompt or ""),
            "response_len": len(response_text or ""),
        }
        if metadata:
            entry.update({"meta": metadata})
        with open(p / "gemini_usage.jsonl", "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception:
        pass


def request_gemini_text_flash_lite(prompt: str, max_retries: int = 6, metadata: dict | None = None) -> dict[str, Any]:
    model = "gemini-2.0-flash-lite"
    resp = request_gemini_text_with_model(prompt, model=model, max_retries=max_retries)
    try:
        _log_usage(model, prompt, str(resp), metadata=metadata)
    except Exception:
        pass
    return resp
