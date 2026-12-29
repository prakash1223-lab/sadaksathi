"""
Tests for municipality and ward fields on community posts.

Follows the same pattern as test_posts.py: session-scoped SQLite test DB,
shared conftest fixtures, rate-limiter reset between tests.
"""

import os
import sys
from datetime import datetime, timezone

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402
from models.flag import Flag  # noqa: E402

URL = "/api/posts"

# A municipality that is in the allowed list.
VALID_MUNICIPALITY = "Kathmandu"
VALID_WARD = 1
VALID_WARD_MAX = 32   # Kathmandu has 32 wards

# Municipality that does NOT exist in the list.
UNKNOWN_MUNICIPALITY = "Gotham"


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _fresh_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


@pytest.fixture(scope="module")
def wards_seed(client):
    """Seed two posts: one with municipality+ward, one without.

    Returns a dict of post ids. Teardown removes all posts created here.
    """
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    owner_id = SEED["users"]["owner"]["id"]
    other_id = SEED["users"]["other"]["id"]

    post_with = Post(
        user_id=owner_id,
        text="Water pipe broken near the crossroad",
        topic="water",
        area_name="Thamel, Kathmandu",
        municipality=VALID_MUNICIPALITY,
        ward=VALID_WARD,
        created_at=now,
    )
    post_without = Post(
        user_id=other_id,
        text="Street lights not working",
        topic="safety",
        area_name="Patan, Lalitpur",
        created_at=now,
    )
    post_other_ward = Post(
        user_id=other_id,
        text="Garbage pile on the corner",
        topic="garbage",
        area_name="Bhaktapur core",
        municipality=VALID_MUNICIPALITY,
        ward=5,
        created_at=now,
    )
    db.add(post_with)
    db.add(post_without)
    db.add(post_other_ward)
    db.commit()
    db.refresh(post_with)
    db.refresh(post_without)
    db.refresh(post_other_ward)

    seed = {
        "post_with": post_with.id,
        "post_without": post_without.id,
        "post_other_ward": post_other_ward.id,
    }
    db.close()

    yield seed

    db = SessionLocal()
    try:
        db.query(SuggestionVote).delete()
        db.query(Suggestion).delete()
        db.query(Post).filter(Post.id.in_(list(seed.values()))).delete(
            synchronize_session=False
        )
        db.query(Flag).filter(Flag.target_type.in_(["post", "suggestion"])).delete(
            synchronize_session=False
        )
        db.commit()
    finally:
        db.close()


# ── 1. Create post with valid municipality + ward — succeeds ──────────────────

def test_create_post_with_valid_municipality_and_ward(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Road flooded near the market",
            "topic": "roads",
            "area_name": "Chabahil",
            "municipality": VALID_MUNICIPALITY,
            "ward": str(VALID_WARD),
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["municipality"] == VALID_MUNICIPALITY
    assert body["ward"] == VALID_WARD


# ── 2. Create post without municipality or ward — backward compat ─────────────

def test_create_post_without_municipality_or_ward(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Garbage not collected",
            "topic": "garbage",
            "area_name": "Lagankhel",
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["municipality"] is None
    assert body["ward"] is None


# ── 3. Create post with only municipality (no ward) — returns 400 ─────────────

def test_create_post_only_municipality_400(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Power cut every evening",
            "topic": "electricity",
            "area_name": "Kalimati",
            "municipality": VALID_MUNICIPALITY,
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 4. Create post with only ward (no municipality) — returns 400 ─────────────

def test_create_post_only_ward_400(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Noise from construction at night",
            "topic": "noise",
            "area_name": "Baneshwor",
            "ward": "3",
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 5. Create post with unknown municipality — returns 400 ────────────────────

def test_create_post_unknown_municipality_400(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Road needs repair",
            "topic": "roads",
            "area_name": "Somewhere",
            "municipality": UNKNOWN_MUNICIPALITY,
            "ward": "1",
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 6. Create post with ward = 0 — returns 400 ───────────────────────────────

def test_create_post_ward_zero_400(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Water issue",
            "topic": "water",
            "area_name": "Thamel",
            "municipality": VALID_MUNICIPALITY,
            "ward": "0",
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 7. Create post with ward above municipality max — returns 400 ─────────────

def test_create_post_ward_above_max_400(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "Safety concern",
            "topic": "safety",
            "area_name": "Thamel",
            "municipality": VALID_MUNICIPALITY,
            "ward": str(VALID_WARD_MAX + 1),
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 8. GET /posts filtered by municipality — returns only matching posts ───────

def test_list_filter_by_municipality(client, wards_seed):
    resp = client.get(URL, params={"municipality": VALID_MUNICIPALITY, "limit": 50})
    assert resp.status_code == 200
    items = resp.json()
    # All returned posts must have the requested municipality.
    for item in items:
        assert item["municipality"] == VALID_MUNICIPALITY
    # Both seeded posts with VALID_MUNICIPALITY are present.
    ids = [item["id"] for item in items]
    assert wards_seed["post_with"] in ids
    assert wards_seed["post_other_ward"] in ids
    # Post without municipality is not present.
    assert wards_seed["post_without"] not in ids


# ── 9. GET /posts filtered by municipality + ward — returns only matching posts

def test_list_filter_by_municipality_and_ward(client, wards_seed):
    resp = client.get(
        URL,
        params={"municipality": VALID_MUNICIPALITY, "ward": str(VALID_WARD), "limit": 50},
    )
    assert resp.status_code == 200
    items = resp.json()
    ids = [item["id"] for item in items]
    # post_with has ward=VALID_WARD
    assert wards_seed["post_with"] in ids
    # post_other_ward has ward=5, not VALID_WARD
    assert wards_seed["post_other_ward"] not in ids
    for item in items:
        assert item["municipality"] == VALID_MUNICIPALITY
        assert item["ward"] == VALID_WARD


# ── 10. GET /posts with ward but no municipality — returns 400 ────────────────

def test_list_ward_without_municipality_400(client):
    resp = client.get(URL, params={"ward": "1"})
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── 11. Post detail response includes municipality and ward fields ─────────────

def test_post_detail_includes_municipality_and_ward(client, wards_seed):
    post_id = wards_seed["post_with"]
    resp = client.get(f"{URL}/{post_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert "municipality" in body
    assert "ward" in body
    assert body["municipality"] == VALID_MUNICIPALITY
    assert body["ward"] == VALID_WARD


def test_post_list_includes_municipality_and_ward_fields(client, wards_seed):
    """municipality and ward fields appear on every item in the list (null for old posts)."""
    resp = client.get(URL, params={"limit": 50})
    assert resp.status_code == 200
    items = resp.json()
    for item in items:
        assert "municipality" in item
        assert "ward" in item
