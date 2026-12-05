"""
Shared category taxonomy for the report wizard (v2 flow).

Single source of truth for issue categories and sub-types, used by:
  - the AI classifier prompt (routes call analyze_civic_photo_bytes)
  - validation of AI suggestions
  - (step 2+) the frontend category picker

The frontend mirrors these keys in frontend/src/constants/categories.js —
keep both in sync when adding categories.

LEGACY_TYPE_MAP maps the old single-dimension road damage types (stored on
existing reports) onto the new taxonomy so old data still makes sense.
No database changes happen in step 1.
"""

CATEGORIES = {
    "roads": {
        "label": "Roads",
        "subtypes": ["pothole", "crack", "broken_surface", "waterlogging", "other"],
    },
    "streetlights_property": {
        "label": "Streetlights & Property",
        "subtypes": [
            "broken_streetlight",
            "damaged_bench",
            "damaged_bus_stop",
            "vandalism",
            "other",
        ],
    },
    "public_safety": {
        "label": "Public Safety",
        "subtypes": [
            "open_manhole",
            "exposed_wires",
            "blocked_footpath",
            "unsafe_construction",
            "other",
        ],
    },
    "garbage": {
        "label": "Garbage",
        "subtypes": ["illegal_dumping", "overflowing_bin", "garbage_pile", "other"],
    },
    "environment": {
        "label": "Environment",
        "subtypes": [
            "polluted_river",
            "illegal_tree_cutting",
            "burning_waste",
            "other",
        ],
    },
}

# Old reports store a single damage_type string (road damage only).
# Map them onto the new <category, subtype> pairs.
LEGACY_TYPE_MAP = {
    "pothole": ("roads", "pothole"),
    "crack": ("roads", "crack"),
    "broken_surface": ("roads", "broken_surface"),
    "waterlogging": ("roads", "waterlogging"),
    "other": ("roads", "other"),
}
