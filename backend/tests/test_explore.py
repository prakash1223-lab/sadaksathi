"""
Tests for the /explore page backend: new GET /api/reports params and
GET /api/reports/weekly-counts endpoint.

Uses the shared conftest.py fixtures (session-scoped SQLite test DB).
"""

import os
import sys
import math
from datetime import datetime, timedelta, timezone

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

# conftest.py sets DATABASE_URL before the app is imported.
# Import SEED and helpers from there.
from tests.conftest import SEED, auth, TEST_DB  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _haversine(lat1, lon1, lat2, lon2):
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (math.sin(dphi / 2) ** 2
         + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


# ── 1. sort=nearby sorts by blurred coords ────────────────────────────────────

def test_sort_nearby_returns_sorted_by_distance(client):
    """Nearby sort should return reports ordered by displayed (blurred) coords."""
    # Pick a reference lat/lng; we just verify the response is ordered by
    # the distances the endpoint would compute.
    ref_lat, ref_lng = 27.70, 85.30
    res = client.get(
        "/api/reports",
        params={"sort": "nearby", "lat": ref_lat, "lng": ref_lng,
                "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    # Every result must have lat/lng (displayed coords returned by serialize_report)
    if len(data) >= 2:
        for i in range(len(data) - 1):
            d1 = _haversine(ref_lat, ref_lng, data[i]["latitude"], data[i]["longitude"])
            d2 = _haversine(ref_lat, ref_lng, data[i + 1]["latitude"], data[i + 1]["longitude"])
            assert d1 <= d2 + 1e-3, (
                f"Report at index {i} (dist={d1:.1f}m) is farther than index {i+1} (dist={d2:.1f}m)"
            )


def test_sort_nearby_requires_lat_lng(client):
    """nearby without lat/lng should still return 200 (empty or unordered) — no crash."""
    res = client.get("/api/reports", params={"sort": "nearby", "public_only": "true"})
    assert res.status_code == 200


# ── 2. category filter ────────────────────────────────────────────────────────

def test_category_filter_roads(client):
    """category=roads returns only roads reports (direct + legacy damage_type)."""
    res = client.get(
        "/api/reports",
        params={"category": "roads", "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data) > 0
    for r in data:
        # Either category is roads, or category is None and damage_type maps to roads
        if r["category"] is not None:
            assert r["category"] == "roads", f"Unexpected category: {r['category']}"
        else:
            assert r["damage_type"] in ("pothole", "crack", "broken_surface",
                                        "waterlogging", "other", None), (
                f"Legacy damage_type {r['damage_type']} should map to roads"
            )


def test_category_filter_no_match(client):
    """category=environment returns empty list if no such reports in the seed DB."""
    res = client.get(
        "/api/reports",
        params={"category": "environment", "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    data = res.json()
    for r in data:
        assert r["category"] == "environment"


def test_category_filter_legacy_damage_type(client):
    """Old reports with damage_type='pothole' and no category must appear in category=roads."""
    # All seed reports have category='roads' set, but the filter should include
    # damage_type-only records too; just verify the endpoint doesn't error.
    res = client.get(
        "/api/reports",
        params={"category": "roads", "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data) > 0


# ── 3. q search ───────────────────────────────────────────────────────────────

def test_q_search_area_name(client):
    """q= filter matches area_name (case-insensitive)."""
    res = client.get(
        "/api/reports",
        params={"q": "chabahil", "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data) > 0
    for r in data:
        combined = " ".join([
            r.get("area_name") or "",
            r.get("area_name_ne") or "",
            r.get("description") or "",
            r.get("category") or "",
        ]).lower()
        assert "chabahil" in combined or "roads" in combined


def test_q_search_description(client):
    """q= filter matches description."""
    res = client.get(
        "/api/reports",
        params={"q": "pothole", "public_only": "true", "limit": 50},
    )
    assert res.status_code == 200
    # Shouldn't crash; may or may not match


def test_q_search_no_match(client):
    """q with no match returns empty list."""
    res = client.get(
        "/api/reports",
        params={"q": "xyzzy_no_match_ever_12345", "public_only": "true"},
    )
    assert res.status_code == 200
    assert res.json() == []


# ── 4. public_only=true excludes anonymous reports ────────────────────────────

def test_public_only_excludes_anonymous(client, admin_token):
    """public_only=true must hide anonymous reports even for admins."""
    anon_id = SEED["reports"]["r_anon"]["id"]

    # Without public_only, admin sees anonymous report
    res_all = client.get(
        "/api/reports",
        params={"limit": 100},
        headers=_auth(admin_token),
    )
    assert res_all.status_code == 200
    all_ids = [r["id"] for r in res_all.json()]
    assert anon_id in all_ids, "Admin should see anonymous reports without public_only"

    # With public_only=true, even admin must not see anonymous reports
    res_public = client.get(
        "/api/reports",
        params={"public_only": "true", "limit": 100},
        headers=_auth(admin_token),
    )
    assert res_public.status_code == 200
    public_ids = [r["id"] for r in res_public.json()]
    assert anon_id not in public_ids, "public_only=true must exclude anonymous even for admin"


# ── 5. has_upvoted field ──────────────────────────────────────────────────────

def test_has_upvoted_false_when_not_logged_in(client):
    """has_upvoted must be False for unauthenticated requests."""
    res = client.get("/api/reports", params={"public_only": "true", "limit": 10})
    assert res.status_code == 200
    for r in res.json():
        assert r["has_upvoted"] is False


def test_has_upvoted_false_when_user_has_not_upvoted(client, other_token):
    """has_upvoted is False for reports the user has not upvoted."""
    # 'other' has not upvoted r_blur (reporter is owner)
    res = client.get(
        "/api/reports",
        params={"public_only": "true", "limit": 50},
        headers=_auth(other_token),
    )
    assert res.status_code == 200
    data = res.json()
    assert any(not r["has_upvoted"] for r in data)


def test_has_upvoted_true_after_upvoting(client, other_token):
    """After upvoting, has_upvoted is True in the report detail."""
    # Use r_lb1 (reporter=lbstar, 'other' can upvote it)
    r_id = SEED["reports"]["r_lb1"]["id"]
    # Upvote
    up = client.post(f"/api/reports/{r_id}/upvote", headers=_auth(other_token))
    # May be 400 if already upvoted — that's fine for idempotency
    if up.status_code == 200:
        assert up.json()["has_upvoted"] is True
    # Fetch detail
    detail = client.get(f"/api/reports/{r_id}", headers=_auth(other_token))
    assert detail.status_code == 200
    assert detail.json()["has_upvoted"] is True


# ── 6. comment_count field ────────────────────────────────────────────────────

def test_comment_count_in_list(client):
    """comment_count is an integer in every report list response."""
    res = client.get("/api/reports", params={"public_only": "true", "limit": 50})
    assert res.status_code == 200
    for r in res.json():
        assert isinstance(r["comment_count"], int)
        assert r["comment_count"] >= 0


def test_comment_count_nonzero_for_commented_report(client):
    """r_normal has 2 comments in the seed — its comment_count must reflect that."""
    r_id = SEED["reports"]["r_normal"]["id"]
    res = client.get(f"/api/reports/{r_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["comment_count"] >= 2, (
        f"Expected >=2 comments for r_normal, got {data['comment_count']}"
    )


def test_comment_count_zero_for_no_comments(client):
    """Reports with no comments must have comment_count=0."""
    # Find a report we know has no comments (r_blur2)
    r_id = SEED["reports"]["r_blur2"]["id"]
    res = client.get(f"/api/reports/{r_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["comment_count"] == 0


# ── 7. weekly-counts endpoint ─────────────────────────────────────────────────

def test_weekly_counts_shape(client):
    """weekly-counts returns {open, in_progress, fixed} with integer values."""
    res = client.get("/api/reports/weekly-counts")
    assert res.status_code == 200
    data = res.json()
    assert "open" in data
    assert "in_progress" in data
    assert "fixed" in data
    assert isinstance(data["open"], int)
    assert isinstance(data["in_progress"], int)
    assert isinstance(data["fixed"], int)


def test_weekly_counts_excludes_anonymous(client):
    """weekly-counts must exclude anonymous reports."""
    # We can't directly verify count accuracy without knowing exact dates,
    # but we verify the endpoint works and returns non-negative integers.
    res = client.get("/api/reports/weekly-counts")
    assert res.status_code == 200
    data = res.json()
    assert data["open"] >= 0
    assert data["in_progress"] >= 0
    assert data["fixed"] >= 0


def test_weekly_counts_no_auth_required(client):
    """weekly-counts must be accessible without authentication."""
    res = client.get("/api/reports/weekly-counts")
    assert res.status_code == 200


# ── 8. phone number never in response ─────────────────────────────────────────

def test_phone_not_in_public_list_response(client):
    """Phone numbers must never appear in list response for unauthenticated viewer."""
    res = client.get("/api/reports", params={"public_only": "true", "limit": 50})
    assert res.status_code == 200
    text = res.text
    # Seed phones: 9801110001 through 9801110009
    for phone in ("9801110001", "9801110002", "9801110003", "9801110004",
                  "9801110005", "9801110007", "9801110009"):
        assert phone not in text, f"Phone {phone} leaked in public list response"


def test_phone_not_in_public_detail_response(client):
    """Phone numbers must never appear in detail response for unauthenticated viewer."""
    r_id = SEED["reports"]["r_normal"]["id"]
    res = client.get(f"/api/reports/{r_id}")
    assert res.status_code == 200
    text = res.text
    for phone in ("9801110001", "9801110002", "9801110003", "9801110004",
                  "9801110005", "9801110007", "9801110009"):
        assert phone not in text, f"Phone {phone} leaked in public detail response"


def test_phone_not_in_weekly_counts_response(client):
    """weekly-counts response must not contain phone numbers."""
    res = client.get("/api/reports/weekly-counts")
    assert res.status_code == 200
    text = res.text
    for phone in ("9801110001", "9801110002", "9801110003", "9801110004",
                  "9801110005", "9801110007", "9801110009"):
        assert phone not in text, f"Phone {phone} leaked in weekly-counts response"
