"""
Gemini Vision Road Damage Classifier.

Uses the Gemini REST API directly via httpx — this works with both AIza...
(AI Studio) and AQ. (Vertex Express) key formats without the google-genai
SDK's silent hang on AQ. keys.

Falls back to rule-based heuristics when the key is missing, invalid, or
the API is unreachable.
"""

import base64
import io
import json
import os
import re

import httpx
import PIL.Image

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
_MODEL = "gemini-3.5-flash-lite"
_TIMEOUT = 20.0  # seconds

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
}


# ---------------------------------------------------------------------------
# Key helpers
# ---------------------------------------------------------------------------

def _get_key() -> str:
    """Return the Gemini API key from env / .env file."""
    # Live env var first
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    # Fall back to reading .env directly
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
# REST helper
# ---------------------------------------------------------------------------

def _image_to_part(image_bytes: bytes) -> dict:
    """Convert raw image bytes to a Gemini inlineData part."""
    b64 = base64.b64encode(image_bytes).decode()
    return {"inlineData": {"mimeType": "image/jpeg", "data": b64}}


def _jpeg_bytes(image_bytes: bytes) -> bytes:
    """Ensure bytes are JPEG (re-encode if necessary)."""
    img = PIL.Image.open(io.BytesIO(image_bytes)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _call_gemini(key: str, parts: list) -> str:
    """POST to the Gemini generateContent REST endpoint, return response text.

    Retries once on 503 (overloaded) with a 2-second pause.
    Raises httpx.HTTPStatusError on other 4xx/5xx, httpx.TimeoutException on timeout.
    """
    import time

    url = f"{_GEMINI_BASE}/{_MODEL}:generateContent"
    headers = {
        "x-goog-api-key": key,
        "Content-Type": "application/json",
    }
    body = {"contents": [{"parts": parts}]}

    for attempt in range(2):
        resp = httpx.post(url, headers=headers, json=body, timeout=_TIMEOUT)
        if resp.status_code == 503 and attempt == 0:
            print("[AI] Gemini 503 — retrying in 3s...", flush=True)
            time.sleep(3)
            continue
        resp.raise_for_status()
        data = resp.json()
        return data["candidates"][0]["content"]["parts"][0]["text"]

    # Should not reach here, but raise if it does
    resp.raise_for_status()
    return ""


# ---------------------------------------------------------------------------
# Fallback (heuristic, no network)
# ---------------------------------------------------------------------------

def _fallback_analysis_bytes(image_bytes: bytes) -> dict:
    """Rule-based fallback when Gemini is unavailable."""
    try:
        img = PIL.Image.open(io.BytesIO(image_bytes)).convert("RGB")
        img_small = img.resize((64, 64))
        pixels = list(img_small.getdata())
        brightness = sum(r + g + b for r, g, b in pixels) / (len(pixels) * 3 * 255)
        dark_ratio = sum(1 for r, g, b in pixels if (r + g + b) / 3 < 80) / len(pixels)
        if dark_ratio > 0.3:
            dmg, sev, desc = "pothole", "high", "Possible road damage detected. Please verify severity."
        elif brightness < 0.35:
            dmg, sev, desc = "crack", "medium", "Surface irregularity detected. Please verify."
        else:
            dmg, sev, desc = "crack", "medium", "Road image received. Manual severity selection recommended."
    except Exception:
        dmg, sev, desc = "crack", "medium", "Image received. Please select severity manually."

    return {
        "is_road_image": True,
        "damage_type": dmg,
        "damage_type_nepali": {"pothole": "गड्ढा", "crack": "चर्को"}.get(dmg, "चर्को"),
        "confidence": 0.45,
        "severity_suggestion": sev,
        "description": desc,
        "description_nepali": "फोटो प्राप्त भयो। कृपया गम्भीरता छान्नुहोस्।",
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
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.S)
        if match:
            return json.loads(match.group())
        raise ValueError(f"Invalid JSON response: {text}")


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
    Returns {"category", "subcategory", "description", "confidence"}.
    Never raises — returns all-null result on any failure.
    """
    from core.categories import CATEGORIES

    key = _get_key()
    if not _is_valid_key(key):
        print(f"[AI] GEMINI_API_KEY missing or invalid (prefix: {key[:6]!r}) — returning nulls")
        return dict(_NULL_CIVIC_RESULT)

    try:
        jpeg = _jpeg_bytes(image_bytes)
        parts = [_image_to_part(jpeg), {"text": _civic_prompt()}]
        text = _call_gemini(key, parts)

        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)

        data = safe_json_parse(text)
        if not isinstance(data, dict):
            return dict(_NULL_CIVIC_RESULT)

        category = data.get("category")
        subcategory = data.get("subcategory")

        if category not in CATEGORIES:
            category, subcategory = None, None
        elif subcategory not in CATEGORIES[category]["subtypes"]:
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
        }

    except httpx.HTTPStatusError as e:
        print(f"[AI] Gemini HTTP {e.response.status_code}: {e.response.text[:200]} — returning nulls")
        return dict(_NULL_CIVIC_RESULT)
    except httpx.TimeoutException:
        print("[AI] Gemini timed out — returning nulls")
        return dict(_NULL_CIVIC_RESULT)
    except Exception as e:
        print(f"[AI] Gemini civic analysis failed: {e} — returning nulls")
        return dict(_NULL_CIVIC_RESULT)


# ---------------------------------------------------------------------------
# Road damage analysis  (legacy wizard step 1 / old report form)
# ---------------------------------------------------------------------------

def analyze_road_image(image_path: str) -> dict:
    if not os.path.exists(image_path):
        raise FileNotFoundError("Image not found")
    with open(image_path, "rb") as f:
        return analyze_road_image_bytes(f.read())


def analyze_road_image_bytes(image_bytes: bytes) -> dict:
    key = _get_key()
    if not _is_valid_key(key):
        print(f"[AI] GEMINI_API_KEY missing or invalid — using fallback analysis")
        return _fallback_analysis_bytes(image_bytes)

    try:
        jpeg = _jpeg_bytes(image_bytes)
        parts = [_image_to_part(jpeg), {"text": PROMPT}]
        text = _call_gemini(key, parts)

        if not text:
            raise ValueError("Empty response from Gemini")
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)

        return safe_json_parse(text)

    except httpx.HTTPStatusError as e:
        print(f"[AI] Gemini HTTP {e.response.status_code}: {e.response.text[:200]} — using fallback")
        return _fallback_analysis_bytes(image_bytes)
    except httpx.TimeoutException:
        print("[AI] Gemini timed out — using fallback")
        return _fallback_analysis_bytes(image_bytes)
    except Exception as e:
        print(f"[AI] Gemini failed: {e} — using fallback")
        return _fallback_analysis_bytes(image_bytes)
