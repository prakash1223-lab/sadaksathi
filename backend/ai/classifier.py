"""
Gemini Vision Road Damage Classifier
Falls back to rule-based analysis if Gemini API key is missing/invalid.
"""

import os
import json
import re
import PIL.Image


PROMPT = """
You are a road damage detection AI for Nepal (SadakSathi app).

Return ONLY valid JSON. No markdown. No explanation.

If NOT a road image:
{
"is_road_image": false,
"damage_type": "not_road",
"damage_type_nepali": "सडकको फोटो होइन",
"confidence": 0.99,
"severity_suggestion": "none",
"description": "Not a road image.",
"description_nepali": "यो सडकको फोटो होइन।"
}

If ROAD image:
{
"is_road_image": true,
"damage_type": "pothole | crack | landslide_debris | waterlogging | good_road",
"damage_type_nepali": "गड्ढा | चर्को | पहिरो | पानी जमेको | राम्रो सडक",
"confidence": 0.0,
"severity_suggestion": "low | medium | high",
"description": "One sentence English",
"description_nepali": "एक वाक्य नेपाली"
}

Rules:
- pothole = high
- crack = medium
- landslide_debris = high
- waterlogging = medium
- good_road = low
"""


def _is_valid_gemini_key(key: str) -> bool:
    """Accept only AIza... (AI Studio) keys.

    AQ. keys are Vertex AI Express keys — they require vertexai=True plus
    project/location config that is not set here, so they silently hang.
    Treat them as invalid so the fallback kicks in immediately.
    """
    return bool(key and len(key) > 20 and key.startswith("AIza"))


def _fallback_analysis(image_path: str) -> dict:
    """
    Rule-based fallback when Gemini is unavailable.
    Uses basic image brightness/color heuristics to guess damage type.
    Always marks is_road_image=True so the form can continue.
    """
    try:
        with open(image_path, "rb") as f:
            return _fallback_analysis_bytes(f.read())
    except Exception:
        return {
            "is_road_image": True,
            "damage_type": "crack",
            "damage_type_nepali": "चर्को",
            "confidence": 0.40,
            "severity_suggestion": "medium",
            "description": "Image received. Please select severity manually.",
            "description_nepali": "फोटो प्राप्त भयो। कृपया गम्भीरता छान्नुहोस्।",
            "_fallback": True,
        }


def _fallback_analysis_bytes(image_bytes: bytes) -> dict:
    """Fallback analysis operating on raw image bytes."""
    import io
    try:
        img = PIL.Image.open(io.BytesIO(image_bytes)).convert("RGB")
        img_small = img.resize((64, 64))
        pixels = list(img_small.getdata())

        brightness = sum(r + g + b for r, g, b in pixels) / (len(pixels) * 3 * 255)
        dark_pixels = sum(1 for r, g, b in pixels if (r + g + b) / 3 < 80)
        dark_ratio = dark_pixels / len(pixels)

        if dark_ratio > 0.3:
            return {
                "is_road_image": True,
                "damage_type": "pothole",
                "damage_type_nepali": "गड्ढा",
                "confidence": 0.55,
                "severity_suggestion": "high",
                "description": "Possible road damage detected. Please verify severity.",
                "description_nepali": "सडकमा क्षति देखिएको छ। कृपया जाँच गर्नुहोस्।",
                "_fallback": True,
            }
        elif brightness < 0.35:
            return {
                "is_road_image": True,
                "damage_type": "crack",
                "damage_type_nepali": "चर्को",
                "confidence": 0.50,
                "severity_suggestion": "medium",
                "description": "Surface irregularity detected. Please verify.",
                "description_nepali": "सतहमा असमानता देखिएको छ।",
                "_fallback": True,
            }
        else:
            return {
                "is_road_image": True,
                "damage_type": "crack",
                "damage_type_nepali": "चर्को",
                "confidence": 0.45,
                "severity_suggestion": "medium",
                "description": "Road image received. Manual severity selection recommended.",
                "description_nepali": "सडकको फोटो प्राप्त भयो। कृपया गम्भीरता छान्नुहोस्।",
                "_fallback": True,
            }
    except Exception:
        return {
            "is_road_image": True,
            "damage_type": "crack",
            "damage_type_nepali": "चर्को",
            "confidence": 0.40,
            "severity_suggestion": "medium",
            "description": "Image received. Please select severity manually.",
            "description_nepali": "फोटो प्राप्त भयो। कृपया गम्भीरता छान्नुहोस्।",
            "_fallback": True,
        }


def safe_json_parse(text: str):
    """Robust JSON parser for Gemini responses."""
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.S)
        if match:
            return json.loads(match.group())
        raise ValueError(f"Invalid JSON response: {text}")


def analyze_road_image(image_path: str) -> dict:
    """Analyse a road image given its local file path."""
    if not os.path.exists(image_path):
        raise FileNotFoundError("Image not found")
    with open(image_path, "rb") as f:
        return analyze_road_image_bytes(f.read())


def _civic_prompt() -> str:
    """Build the report-wizard (step 1) prompt from the shared category list."""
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


_NULL_CIVIC_RESULT = {
    "category": None,
    "subcategory": None,
    "description": None,
    "confidence": 0.0,
}


def analyze_civic_photo_bytes(image_bytes: bytes) -> dict:
    """
    Report-wizard (step 1) analysis: classify a photo against the shared
    category taxonomy. Returns:
        {"category": key|null, "subcategory": key|null,
         "description": one-sentence English | null, "confidence": 0.0-1.0}

    Never raises: on any Gemini failure (missing key, network error, bad
    JSON, unknown keys) it returns the all-null result with confidence 0.
    """
    import io

    from core.config import settings
    from core.categories import CATEGORIES

    api_key = os.environ.get("GEMINI_API_KEY", "") or (settings.GEMINI_API_KEY or "") or (settings.gemini_key or "")
    if not _is_valid_gemini_key(api_key):
        prefix = api_key[:6] if api_key else "(empty)"
        if api_key.startswith("AQ."):
            print(f"[AI] GEMINI_API_KEY starts with 'AQ.' — this is a Vertex AI Express key. "
                  f"It requires vertexai=True + project/location config. "
                  f"Get an AI Studio key (AIza...) from https://aistudio.google.com instead.")
        else:
            print(f"[AI] GEMINI_API_KEY not valid (prefix: {prefix}) — civic analysis returning nulls")
        return dict(_NULL_CIVIC_RESULT)

    try:
        from google import genai
        from google.genai import types as _gtypes
        import PIL.Image as _PIL

        client = genai.Client(
            api_key=api_key,
            http_options=_gtypes.HttpOptions(timeout=20000),  # 20 s timeout
        )
        image = _PIL.open(io.BytesIO(image_bytes)).convert("RGB")

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[image, _civic_prompt()],
        )

        text = (response.text or "").strip()
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)

        data = safe_json_parse(text)
        if not isinstance(data, dict):
            return dict(_NULL_CIVIC_RESULT)

        category = data.get("category")
        subcategory = data.get("subcategory")

        # Validate keys against the shared taxonomy; unknown -> null.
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

    except Exception as e:
        print(f"[AI] Gemini civic analysis failed: {e} — returning nulls")
        return dict(_NULL_CIVIC_RESULT)


def analyze_road_image_bytes(image_bytes: bytes) -> dict:
    """Analyse a road image given raw bytes (no filesystem dependency)."""
    import io

    api_key = os.environ.get("GEMINI_API_KEY", "")

    # Use fallback if key is missing or clearly invalid
    if not _is_valid_gemini_key(api_key):
        prefix = api_key[:6] if api_key else "(empty)"
        if api_key.startswith("AQ."):
            print("[AI] GEMINI_API_KEY is a Vertex Express key (AQ.) — using fallback")
        else:
            print(f"[AI] GEMINI_API_KEY not valid (prefix: {prefix}) — using fallback analysis")
        return _fallback_analysis_bytes(image_bytes)

    try:
        from google import genai
        from google.genai import types as _gtypes
        import PIL.Image as _PIL

        client = genai.Client(
            api_key=api_key,
            http_options=_gtypes.HttpOptions(timeout=20000),  # 20 s timeout
        )
        image = _PIL.open(io.BytesIO(image_bytes)).convert("RGB")

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[image, PROMPT],
        )

        if not response.text:
            raise ValueError("Empty response from Gemini")

        text = response.text.strip()

        # Strip markdown code fences if present
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)

        return safe_json_parse(text)

    except Exception as e:
        print(f"[AI] Gemini failed: {e} — using fallback")
        return _fallback_analysis_bytes(image_bytes)