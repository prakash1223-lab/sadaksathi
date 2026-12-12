"""
Text-moderation rules shared by comment and review endpoints.
"""

import re

# ── Digit normalisation ───────────────────────────────────────────────────────

# Nepali digits: ०१२३४५६७८९
_NEPALI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Arabic-Indic (Eastern Arabic) digits: ٠١٢٣٤٥٦٧٨٩
_ARABIC_INDIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def _normalise(text: str) -> str:
    return text.translate(_NEPALI_DIGITS).translate(_ARABIC_INDIC_DIGITS)


# ── Phone-number pattern ──────────────────────────────────────────────────────
# Optional leading "+" then:
# digit, then 1-or-more groups of (optional-single-separator digit+),
# where the total digit count in the whole match is >= 7.
#
# Strategy: match any run of digits and separators that starts (and ends) with
# a digit, is optionally preceded by "+", and contains at least 7 digits total,
# with the constraint that no two separators appear back-to-back.
#
# Pattern breakdown:
#   \+?           optional leading plus
#   \d            first digit
#   (?:[- .()]\d|\d)+   one or more of: (single separator then digit) OR just digit
#
# Then verify the total digit count is >= 7 via a helper.
#
# We use a broader initial regex to find candidates and then filter.

_PHONE_CANDIDATE = re.compile(
    r"""
    (?<!\w)         # not preceded by a word character (avoid matching inside words)
    (\+?            # optional leading plus
    \d              # first digit
    (?:[\ \-.()\d]  # then: separator or digit
    (?!\s{2})       # not followed by double space (extra guard)
    )*\d)           # end with a digit
    (?!\w)          # not followed by word char
    """,
    re.VERBOSE,
)

# Stricter: a valid phone token has at most ONE separator between any two
# consecutive digits (no two non-digit chars in a row inside the number).
_HAS_DOUBLE_SEP = re.compile(r"\D{2,}")


def _is_phone(token: str) -> bool:
    """Return True if *token* looks like a phone number (>=7 digits, valid seps)."""
    # Strip the optional leading plus before separator check
    core = token.lstrip("+")
    # No two consecutive non-digits
    if _HAS_DOUBLE_SEP.search(core):
        return False
    # Count digits
    digit_count = sum(1 for ch in token if ch.isdigit())
    return digit_count >= 7


def _contains_phone(text: str) -> bool:
    for m in _PHONE_CANDIDATE.finditer(text):
        if _is_phone(m.group(0)):
            return True
    return False


# ── Link pattern ──────────────────────────────────────────────────────────────

_COMMON_TLDS = (
    "com", "np", "org", "net", "io", "me", "ly", "info", "co",
    "gov", "edu", "app", "xyz",
)

_EXPLICIT_SCHEME = re.compile(r"https?://|www\.", re.IGNORECASE)

# word.TLD boundary — word must have a non-dot char, TLD is one of the common ones
_TLD_PATTERN = re.compile(
    r"(?<!\w)"                      # not preceded by a word char
    r"\w[\w\-]*"                    # word part (at least one word char)
    r"\."
    r"(?:" + "|".join(_COMMON_TLDS) + r")"
    r"(?:\b|/)",                    # word boundary or slash (path follows)
    re.IGNORECASE,
)


def _contains_link(text: str) -> bool:
    if _EXPLICIT_SCHEME.search(text):
        return True
    if _TLD_PATTERN.search(text):
        return True
    return False


# ── Email pattern ─────────────────────────────────────────────────────────────

_EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")


def _contains_email(text: str) -> bool:
    return bool(_EMAIL_PATTERN.search(text))


# ── Public API ────────────────────────────────────────────────────────────────

def contains_blocked_contact(text: str) -> bool:
    """Return True if *text* contains a phone number, a link, or an email address."""
    normalised = _normalise(text)
    return (
        _contains_phone(normalised)
        or _contains_link(normalised)
        or _contains_email(normalised)
    )
