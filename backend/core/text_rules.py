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


# ── Date removal (fix false-positives) ───────────────────────────────────────
# Remove date-like tokens from already-digit-normalised text before the phone
# check.  A "date token" matches yyyy-mm-dd, dd-mm-yyyy (and . / variants)
# where yyyy is 4 digits, mm and dd are 1–2 digits, and both separators are
# the same character.  Only removed when NOT preceded or followed by another
# digit (so a phone number is never consumed as a date).
#
# Groups:
#   (1) yyyy sep mm sep dd   — ISO-ish order
#   (2) dd sep mm sep yyyy   — day-first order

_DATE_TOKEN = re.compile(
    r"""
    (?<!\d)                           # not preceded by a digit
    (?:
        \d{4}([-./])\d{1,2}\1\d{1,2} # yyyy SEP mm SEP dd  (backreference \1)
        |
        \d{1,2}([-./])\d{1,2}\2\d{4} # dd SEP mm SEP yyyy  (backreference \2)
    )
    (?!\d)                            # not followed by a digit
    """,
    re.VERBOSE,
)


def _strip_dates(text: str) -> str:
    """Remove date-like tokens so they are not misidentified as phone numbers."""
    return _DATE_TOKEN.sub(" ", text)


# ── Phone-number pattern ──────────────────────────────────────────────────────
# Optional leading "+" then:
# digit, then 1-or-more groups of (optional-single-separator digit+),
# where the total digit count in the whole match is >= 7.
#
# Strategy: match any run of digits and separators that starts (and ends) with
# a digit, is optionally preceded by "+", and contains at least 7 digits total,
# with the constraint that no two separators appear back-to-back.
#
# Fix (bypass): use (?<!\d) / (?!\d) instead of (?<!\w) / (?!\w) so that a
# phone number glued to letters (e.g. "call9841234567", "9841234567abc") is
# still detected.  Word characters include letters; digit-only guards ensure
# that only digit continuation is excluded, not letters.

_PHONE_CANDIDATE = re.compile(
    r"""
    (?<!\d)         # not preceded by a digit (but letters/symbols are fine)
    (\+?            # optional leading plus
    \d              # first digit
    (?:[\ \-.()\d]  # then: separator or digit
    (?!\s{2})       # not followed by double space (extra guard)
    )*\d)           # end with a digit
    (?!\d)          # not followed by a digit (but letters/symbols are fine)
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
    # Remove date-like tokens first so e.g. "2026-12-12" is not flagged.
    cleaned = _strip_dates(text)
    for m in _PHONE_CANDIDATE.finditer(cleaned):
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

# Fix (false-positive on missing space after full stop):
# When a TLD match is Capitalised (first letter upper, rest lower — like "Me"
# or "Co"), AND the character immediately before the dot is a lower-case letter,
# AND the match is NOT followed by a "/", it is a sentence break, not a URL.
# "fix.me"  → lowercase TLD → still blocked
# "now.Me"  → Capitalised TLD, preceded by lowercase 'w' → allowed
# "bit.ly"  → lowercase TLD → blocked
# "wa.me/9" → '/' follows  → blocked
_CAPITALISED_TLD = re.compile(r"^[A-Z][a-z]+$")


def _is_sentence_break(full_text: str, match) -> bool:
    """Return True when this TLD match is a sentence break, not a URL."""
    matched = match.group(0)
    # Extract only the TLD part (after the dot, strip trailing '/' or word-boundary)
    dot_pos = matched.index(".")
    tld_part = matched[dot_pos + 1:].rstrip("/")

    # TLD must be Capitalised (first upper, rest lower)
    if not _CAPITALISED_TLD.match(tld_part):
        return False

    # The character right before the dot must be a lower-case letter
    dot_abs = match.start() + dot_pos
    if dot_abs == 0:
        return False
    preceding = full_text[dot_abs - 1]
    if not preceding.islower():
        return False

    # Must NOT be followed by "/"
    after_match = full_text[match.end():]
    if after_match.startswith("/"):
        return False

    return True


def _contains_link(text: str) -> bool:
    if _EXPLICIT_SCHEME.search(text):
        return True
    for m in _TLD_PATTERN.finditer(text):
        if not _is_sentence_break(text, m):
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
