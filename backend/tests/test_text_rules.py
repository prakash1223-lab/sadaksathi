"""
Tests for core/text_rules.py and the contact-filter enforcement in
the comment and review routes.
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from core.text_rules import contains_blocked_contact  # noqa: E402
from tests.conftest import SEED, auth  # noqa: E402
from core.security import create_access_token  # noqa: E402


# ── Unit tests: must-block ────────────────────────────────────────────────────

@pytest.mark.parametrize("text", [
    # Exact digits
    "9841234567",
    "01-4412345",
    # With separators
    "98 4123 4567",
    "+977-984-1234567",
    "call 9841-234-567",
    # Nepali digits
    "९८४१२३४५६७",
    # Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩)
    "٩٨٤١٢٣٤٥٦٧",
    # Mixed Nepali and ASCII
    "९८-41234567",
    # Parentheses as separator
    "(977)9841234567",
    # Dot-separated
    "984.1234567",
    # Longer international format
    "+1-800-555-1234",
    # Links with explicit scheme
    "https://example.com",
    "http://road.gov.np/report",
    "www.sadaksathi.com",
    # Domain + TLD
    "bit.ly/abc123",
    "t.me/sadaksathi",
    "wa.me/9771234567",
    "example.np",
    "site.org",
    "app.io",
    # Email
    "user@example.com",
    "reporter@domain.np",
    "test.user+tag@sub.domain.org",
    # Phone embedded in sentence
    "Call me at 9841234567 for details",
    "Contact: +977-984-1234567",
    # Link embedded in sentence
    "More info at https://road.gov.np",
    "Visit bit.ly/xyz for the form",
    # Email embedded in sentence
    "Send to test@example.com please",

    # ── Fix 1: bypass — phone glued to letters must be blocked ──────────────
    "call9841234567",
    "फोन9841234567",
    "9841234567abc",

    # ── Fix 2: dates that are part of a longer phone-like string ────────────
    # These must still be blocked (not mistakenly stripped as dates)
    "2026-12-12-9841234567",

    # ── Fix 3: TLD links that are genuinely links ───────────────────────────
    "bit.ly/abc",
    "visit abc.np",
    "wa.me/977984",
    "t.me/abc",
    "go to site.com",

    # ── Additional must-block from task spec ────────────────────────────────
    "9 8 4 1 2 3 4 5 6 7",
    "+977-984-1234567",
    "९८४१२३४५६७",
    "01-4412345",
    "mail me at a@b.com",
    "www.test",
])
def test_blocked(text):
    assert contains_blocked_contact(text), f"Should have been blocked: {text!r}"


# ── Unit tests: must-allow ────────────────────────────────────────────────────

@pytest.mark.parametrize("text", [
    # Must-allow from spec
    "Pothole is 2 meters wide and 15 cm deep",
    "Ward 10, near 3 shops",
    "since 2023",
    "Rs. 5000",
    "123456",
    "I saw it at 7:30 pm",
    # Other safe sentences
    "The road has been broken for 3 days",
    "It is about 500 meters from the main junction",
    "There are 2 potholes, each about 30 cm wide",
    "Fixed at 9 AM today",
    "Near shop 12 on the main road",
    "Section 5, block 3",
    "Approximately 1.5 km from the school",
    # Dot in sentence that is NOT a domain
    "Fix it.Please check immediately",
    "It is 1.5 meters deep",
    "Look at section 2.3 of the form",
    # Short digit sequences
    "Floor 5",
    "Call ward 10",
    "Only 6 digits: 123456",
    # Time values
    "7:30 pm",
    "seen at 10:45",
    # Year references
    "Built in 2020",
    "Since January 2023",
    # Currency
    "Rs. 500",
    "Cost is NPR 1200",

    # ── Fix 2: date false-positives — these must be ALLOWED ─────────────────
    "Reported on 2026-12-12 and still not fixed",
    "Opened on 15.12.2026 near the bridge",
    "BS date 2083-08-27 was the last visit",
    "२०८३-०८-२७ मा रिपोर्ट गरियो",

    # ── Fix 3: missing space after full stop — must be ALLOWED ──────────────
    "Please fix this road now.Me and my family use it",

    # ── Additional must-allow from task spec ────────────────────────────────
    "Pothole is 2 meters wide and 15 cm deep",
    "Ward 10, near 3 shops, since 2023, Rs. 5000",
    "I saw it at 7:30 pm",
    "Coordinates 27.7172, 85.3240",
    "Rs 1,00,000 was spent",
    "वडा नं. १० मा",
])
def test_allowed(text):
    assert not contains_blocked_contact(text), f"Should have been allowed: {text!r}"


# ── Unit tests: must-block phone-with-separators (from spec) ─────────────────

@pytest.mark.parametrize("text", [
    # These must still be BLOCKED (phone-like, not dates)
    "9841234567",
    "98-41-23-45-67",
    "984-123-4567",
])
def test_phone_separator_blocked(text):
    assert contains_blocked_contact(text), f"Should have been blocked: {text!r}"


# ── Route tests ───────────────────────────────────────────────────────────────

def test_comment_with_phone_number_returns_400(client, seed):
    """POSTing a comment with a phone number → 400."""
    report_id = seed["reports"]["r_plain"]["id"]
    resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "Call me at 9841234567"},
        headers=auth(seed["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert "phone" in resp.json()["detail"].lower() or "link" in resp.json()["detail"].lower()


def test_comment_with_link_returns_400(client, seed):
    """POSTing a comment with a URL → 400."""
    report_id = seed["reports"]["r_plain"]["id"]
    resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "See https://example.com for details"},
        headers=auth(seed["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert "link" in resp.json()["detail"].lower() or "phone" in resp.json()["detail"].lower()


def test_comment_with_email_returns_400(client, seed):
    """POSTing a comment with an email address → 400."""
    report_id = seed["reports"]["r_plain"]["id"]
    resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "Send details to user@example.com"},
        headers=auth(seed["tokens"]["owner"]),
    )
    assert resp.status_code == 400


def test_normal_comment_returns_201(client, seed):
    """POSTing a safe comment → 201."""
    report_id = seed["reports"]["r_plain"]["id"]
    resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "The pothole is about 2 meters wide and getting worse"},
        headers=auth(seed["tokens"]["owner"]),
    )
    assert resp.status_code == 201


def test_review_with_link_returns_400(client, seed):
    """POSTing a review with a link in the content → 400.
    Uses r_lb2 (status=fixed, owned by lbstar). The 'owner' user has not yet
    reviewed it in this test session, so the review is unique.
    """
    report_id = seed["reports"]["r_lb2"]["id"]
    # Use a fresh user to avoid unique constraint (other already reviewed r_lb2 in conftest)
    from core.database import SessionLocal
    from models.user import User
    db = SessionLocal()
    try:
        u = User(
            name="ReviewLinkTester",
            phone="9777000099",
            email="rl@test.com",
            hashed_password=__import__("core.security", fromlist=["hash_password"]).hash_password("pass"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
    finally:
        db.close()

    token = create_access_token({"sub": str(uid)})
    resp = client.post(
        f"/api/reports/{report_id}/reviews",
        json={"rating": 4, "content": "Great fix! See bit.ly/xyz for photos"},
        headers=auth(token),
    )
    assert resp.status_code == 400
    assert "link" in resp.json()["detail"].lower() or "phone" in resp.json()["detail"].lower()


def test_review_without_content_is_allowed(client, seed):
    """A review with no content (content=None) → 201 (contact check skipped)."""
    report_id = seed["reports"]["r_lb2"]["id"]
    # Use a fresh user (other already reviewed, we need a new reviewer)
    from core.database import SessionLocal
    from models.user import User
    db = SessionLocal()
    try:
        u = User(
            name="ReviewNoContent",
            phone="9777000098",
            email="rnc@test.com",
            hashed_password=__import__("core.security", fromlist=["hash_password"]).hash_password("pass"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
    finally:
        db.close()

    token = create_access_token({"sub": str(uid)})
    resp = client.post(
        f"/api/reports/{report_id}/reviews",
        json={"rating": 3},
        headers=auth(token),
    )
    assert resp.status_code == 201
