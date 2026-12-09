"""
Gemini Vision Road Damage Classifier.

Uses the Gemini REST API directly via httpx — works with both AIza... (AI
Studio) and AQ. (Vertex Express) key formats.

Model fallback chain: tries each model in _MODELS in order, stops at the
first 200. This survives per-model 503 "high demand" errors that have been
the main failure mode.

analyze_civic_photo_bytes() returns a dict that always includes an
"ai_status" key so callers can distinguish:
  "ok"          — Gemini responded and found (or didn't find) a civic issue
  "unavailable" — network error, timeout, all models 503/429, or bad key
  "error"       — unexpected exception (logged)
"""

import base64
import io
import json
import os
import re
import time

import httpx
import PIL.Image

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

# Fallback chain: tried in order, first 200 wins.
# gemini-flash-latest is an alias that always points to the current stable
# Flash model, so it acts as a final catch-all.
_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-3.8-flash",
]

_TIMEOUT = 20.0   # seconds per attempt
_RETRY_PAUSE = 2  # seconds between model attempts

PROMPT = """
You are a road damage detection AI for Nepal (SadakSathi app).

Return ONLY valid JSON. No markdown. No explanation.

If NOT a road image:
{"is_road_image": false, "damage_type": "not_road", "damage_type_nepali": "सडकको फोटो होइन", "confidence": 0.99, "severity_suggestion": "none", "description": "Not a road image.", "description_nepali": "यो सडकको फोटो होइन।"}

If ROAD image:
{"is_road_image": true, "damage_type": "pothole | crack | landslide_debris | waterlogging | good_road", "damage_type_nepali": "गड्ढा | चर्को | पहिरो | पानी जमेको | राम्रो सडक", "confidence": 0.0, "severity_suggestion": "low | medium | high", "description": "One sentence English", "description_nepali": "एक वाक्य नेपाली"}

Rules: pothole=high, crack=medium, landslide_debris=high, waterlogging=medium, good_road=low
"""

_NULL_CIVIC_RESULT = {
    "category": None,
    "subcategory": None,
    "description": None,
    "confidence": 0.0,
    "ai_status": "ok",        # "ok" means Gemini ran; category=None means no issue found
}

_UNAVAILABLE_CIVIC_RESULT = {
    "category": None,
    "subcategory": None,
    "description": None,
    "confidence": 0.0,
    "ai_status": "unavailable",
}


# ---------------------------------------------------------------------------
# Key helpers
# ---------------------------------------------------------------------------

def _get_key() -> str:
    """Return the Gemini API key from live env var or .env file."""
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    try:
        env_file = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
        with open(env_file) as f:
            for line in f:
                line = line.strip()
                if line.startswith("GEMINI_API_KEY="):
                    return line.split("=", 1)[1].strip()
    except Exception:
        pass
    return ""


def _is_valid_key(key: str) -> bool:
    """Accept AIza... (AI Studio) and AQ. (Vertex Express) keys."""
    return bool(key and len(key) > 20 and (key.startswith("AIza") or key.startswith("AQ.")))


# ---------------------------------------------------------------------------
# REST helpers
# ---------------------------------------------------------------------------

def _image_to_part(image_bytes: bytes) -> dict:
    b64 = base64.b64encode(image_bytes).decode()
    return {"inlineData": {"mimeType": "image/jpeg", "data": b64}}


def _jpeg_bytes(image_bytes: bytes) -> bytes:
    img = PIL.Image.open(io.BytesIO(image_bytes)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _call_gemini(key: str, parts: list) -> str:
    """Try each model in _MODELS in order; return the first successful response text.

    Raises:
        httpx.HTTPStatusError  — non-503/non-429 HTTP error (e.g. 400, 403, 404)
        httpx.TimeoutException — all models timed out
        RuntimeError           — all models returned 503/429 (demand / quota)
    """
    last_err = None
    headers = {
        "x-goog-api-key": key,
        "Content-Type": "application/json",
    }
    body = {"contents": [{"parts": parts}]}

    for i, model in enumerate(_MODELS):
        url = f"{_GEMINI_BASE}/{model}:generateContent"
        if i > 0:
            time.sleep(_RETRY_PAUSE)
        try:
            resp = httpx.post(url, headers=headers, json=body, timeout=_TIMEOUT)
        except httpx.TimeoutException as e:
            print(f"[AI] {model}: timeout — trying next", flush=True)
            last_err = e
            continue

        if resp.status_code == 200:
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            print(f"[AI] {model}: 200 OK", flush=True)
            return text

        if resp.status_code in (503, 429):
            detail = resp.json().get("error", {}).get("message", "")[:120]
            print(f"[AI] {model}: {resp.status_code} ({detail}) — trying next", flush=True)
            last_err = RuntimeError(f"{resp.status_code} on {model}: {detail}")
            continue

        # 400/403/404 are not retryable across models
        print(f"[AI] {model}: HTTP {resp.status_code} — {resp.text[:200]}", flush=True)
        resp.raise_for_status()

    # All models exhausted
    raise last_err or RuntimeError("All Gemini models returned 503/429")


# ---------------------------------------------------------------------------
# Fallback (heuristic, no network)
# ---------------------------------------------------------------------------

def _fallback_analysis_bytes(image_bytes: bytes) -> dict:
    try:
        img = PIL.Image.open(io.BytesIO(image_bytes)).convert("RGB")
        img_small = img.resize((64, 64))
        pixels = list(img_small.getdata())
        brightness = sum(r + g + b for r, g, b in pixels) / (len(pixels) * 3 * 255)
        dark_ratio = sum(1 for r, g, b in pixels if (r + g + b) / 3 < 80) / len(pixels)
        if dark_ratio > 0.3:
            dmg, sev, desc = "pothole", "high", "Possible road damage detected."
        elif brightness < 0.35:
            dmg, sev, desc = "crack", "medium", "Surface irregularity detected."
        else:
            dmg, sev, desc = "crack", "medium", "Road image received."
    except Exception:
        dmg, sev, desc = "crack", "medium", "Image received."

    return {
        "is_road_image": True,
        "damage_type": dmg,
        "damage_type_nepali": {"pothole": "गड्ढा", "crack": "चर्को"}.get(dmg, "चर्को"),
        "confidence": 0.45,
        "severity_suggestion": sev,
        "description": desc,
        "description_nepali": "फोटो प्राप्त भयो।",
        "_fallback": True,
    }


def _fallback_analysis(image_path: str) -> dict:
    try:
        with open(image_path, "rb") as f:
            return _fallback_analysis_bytes(f.read())
    except Exception:
        return _fallback_analysis_bytes(b"")


# ---------------------------------------------------------------------------
# JSON parsing
# ---------------------------------------------------------------------------

def safe_json_parse(text: str):
    text = text.strip()
    # Strip markdown code fences
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
        text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.S)
        if match:
            return json.loads(match.group())
        raise ValueError(f"Invalid JSON response: {text!r}")


# ---------------------------------------------------------------------------
# Civic photo analysis  (wizard step 1)
# ---------------------------------------------------------------------------

def _civic_prompt() -> str:
    from core.categories import CATEGORIES
    lines = [
        "You are a civic-issue detection AI for the SadakSathi app in Nepal.",
        "Look at the photo and decide whether it shows a civic issue that a",
        "municipality should fix. Selfies, random objects, pets, food, blurry or",
        "unrecognisable photos are NOT civic issues.",
        "",
        "Choose the category and subcategory ONLY from this list:",
    ]
    for key, cat in CATEGORIES.items():
        lines.append(f"- category \"{key}\" ({cat['label']}): " + ", ".join(cat["subtypes"]))
    lines += [
        "",
        "Return ONLY valid JSON, no markdown, no explanation:",
        '{"category": "<category key or null>",',
        ' "subcategory": "<subcategory key or null>",',
        ' "description": "<one short English sentence describing the issue, or null>",',
        ' "confidence": <number 0.0-1.0>}',
        "",
        "If the photo is not a civic issue, return category null, subcategory null,",
        "description null, confidence 0.0.",
    ]
    return "\n".join(lines)


def analyze_civic_photo_bytes(image_bytes: bytes) -> dict:
    """
    Classify a photo against the shared category taxonomy.

    Returns a dict with keys: category, subcategory, description, confidence,
    ai_status ("ok" | "unavailable" | "error").

    Never raises.
    """
    from core.categories import CATEGORIES

    key = _get_key()
    if not _is_valid_key(key):
        prefix = key[:6] if key else "(empty)"
        if key.startswith("AQ."):
            print(f"[AI] Key is AQ. (Vertex Express) — prefix {prefix!r}. "
                  f"Get an AIza key from aistudio.google.com or use AQ. which is "
                  f"also accepted. Key accepted.", flush=True)
        else:
            print(f"[AI] Key invalid (prefix {prefix!r}) — returning unavailable", flush=True)
            return dict(_UNAVAILABLE_CIVIC_RESULT)

    try:
        jpeg = _jpeg_bytes(image_bytes)
        print(f"[AI] analyze_civic: jpeg={len(jpeg)}B key={key[:6]}... models={_MODELS}", flush=True)
        parts = [_image_to_part(jpeg), {"text": _civic_prompt()}]
        raw_text = _call_gemini(key, parts)
        print(f"[AI] Raw model text: {raw_text!r}", flush=True)

        data = safe_json_parse(raw_text)
        if not isinstance(data, dict):
            print(f"[AI] Response is not a dict: {type(data)}", flush=True)
            return dict(_NULL_CIVIC_RESULT)

        category = data.get("category")
        subcategory = data.get("subcategory")
        print(f"[AI] Parsed: category={category!r} subcategory={subcategory!r}", flush=True)

        if category not in CATEGORIES:
            if category is not None:
                print(f"[AI] category {category!r} not in taxonomy — nulling", flush=True)
            category, subcategory = None, None
        elif subcategory not in CATEGORIES[category]["subtypes"]:
            print(f"[AI] subcategory {subcategory!r} not in {CATEGORIES[category]['subtypes']} — nulling sub", flush=True)
            subcategory = None

        try:
            confidence = float(data.get("confidence") or 0.0)
        except (TypeError, ValueError):
            confidence = 0.0
        confidence = max(0.0, min(1.0, confidence))

        description = data.get("description")
        if not isinstance(description, str) or not description.strip():
            description = None

        return {
            "category": category,
            "subcategory": subcategory,
            "description": description,
            "confidence": confidence,
            "ai_status": "ok",
        }

    except (RuntimeError, httpx.TimeoutException) as e:
        print(f"[AI] Gemini unavailable: {e}", flush=True)
        return dict(_UNAVAILABLE_CIVIC_RESULT)
    except httpx.HTTPStatusError as e:
        print(f"[AI] Gemini HTTP {e.response.status_code}: {e.response.text[:200]}", flush=True)
        return dict(_UNAVAILABLE_CIVIC_RESULT)
    except Exception as e:
        print(f"[AI] Unexpected error: {type(e).__name__}: {e}", flush=True)
        return {**_NULL_CIVIC_RESULT, "ai_status": "error"}


# ---------------------------------------------------------------------------
# Road damage analysis  (legacy wizard / old report form)
# ---------------------------------------------------------------------------

def analyze_road_image(image_path: str) -> dict:
    if not os.path.exists(image_path):
        raise FileNotFoundError("Image not found")
    with open(image_path, "rb") as f:
        return analyze_road_image_bytes(f.read())


def analyze_road_image_bytes(image_bytes: bytes) -> dict:
    key = _get_key()
    if not _is_valid_key(key):
        print("[AI] Key invalid — using fallback analysis", flush=True)
        return _fallback_analysis_bytes(image_bytes)

    try:
        jpeg = _jpeg_bytes(image_bytes)
        parts = [_image_to_part(jpeg), {"text": PROMPT}]
        raw_text = _call_gemini(key, parts)

        if not raw_text:
            raise ValueError("Empty response from Gemini")

        data = safe_json_parse(raw_text)
        return data

    except (RuntimeError, httpx.TimeoutException) as e:
        print(f"[AI] Gemini unavailable for road analysis: {e} — using fallback", flush=True)
        return _fallback_analysis_bytes(image_bytes)
    except httpx.HTTPStatusError as e:
        print(f"[AI] Gemini HTTP {e.response.status_code} — using fallback", flush=True)
        return _fallback_analysis_bytes(image_bytes)
    except Exception as e:
        print(f"[AI] Road analysis error: {e} — using fallback", flush=True)
        return _fallback_analysis_bytes(image_bytes)
