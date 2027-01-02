"""
Tests for municipality and ward fields on reports.

Follows the same pattern as test_post_wards.py: session-scoped SQLite test DB,
shared conftest fixtures, rate-limiter reset between tests.

POST /reports/v2 requires a real photo upload; we create a minimal JPEG with PIL.
"""

import io
import os
import sys
from datetime import datetime, timezone

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.report import Report  # noqa: E402

REPORTS_URL = "/api/reports"
V2_URL = "/api/reports/v2"

VALID_MUNICIPALITY = "Kathmandu"
VALID_WARD = 3
VALID_WARD_MAX = 32   # Kathmandu has 32 wards
UNKNOWN_MUNICIPALITY = "Gotham"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _jpeg() -> bytes:
    """Minimal valid JPEG for photo upload."""
    from PIL import Image
    buf = io.BytesIO()
    img = Image.new("RGB", (10, 10), color=(100, 150, 200))
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _v2_data(**overrides):
    """Base form data for POST /reports/v2 with all required fields."""
    base = {
        "category": "roads",
        "subcategory": "pothole",
        "severity": "minor",
        "lat": "27.7172",
        "lng": "85.3240",
    }
    base.update(overrides)
    return base


def _v2_files():
    """Minimal photo files dict for POST /reports/v2."""
    return {"photo": ("photo.jpg", io.BytesIO(_jpeg()), "image/jpeg")}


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
    """Seed reports: one with municipality+ward (approved), one without, one anonymous with ward.

    Teardown removes all seeded rows.
    """
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    owner_id = SEED["users"]["owner"]["id"]
    other_id = SEED["users"]["other"]["id"]

    r_with = Report(
        reporter_id=owner_id,
        title="Pothole in ward",
        latitude=27.7172,
        longitude=85.3240,
        severity="minor",
        status="pending",
        category="roads",
        subcategory="pothole",
        municipality=VALID_MUNICIPALITY,
        ward=VALID_WARD,
        created_at=now,
    )
    r_without = Report(
        reporter_id=other_id,
        title="Broken streetlight",
        latitude=27.7050,
        longitude=85.3100,
        severity="minor",
        status="pending",
        category="roads",
        subcategory="pothole",
        created_at=now,
    )
    r_other_ward = Report(
        reporter_id=other_id,
        title="Garbage overflow",
        latitude=27.7300,
        longitude=85.3300,
        severity="minor",
        status="pending",
        category="roads",
        subcategory="pothole",
        municipality=VALID_MUNICIPALITY,
        ward=7,
        created_at=now,
    )
    # Anonymous report with ward — must not appear in public ward filter
    r_anon_ward = Report(
        reporter_id=owner_id,
        title="Anonymous road issue",
        latitude=27.7400,
        longitude=85.3400,
        severity="minor",
        status="pending",
        category="roads",
        subcategory="pothole",
        municipality=VALID_MUNICIPALITY,
        ward=VALID_WARD,
        is_anonymous=True,
        created_at=now,
    )
    db.add(r_with)
    db.add(r_without)
    db.add(r_other_ward)
    db.add(r_anon_ward)
    db.commit()
    for r in (r_with, r_without, r_other_ward, r_anon_ward):
        db.refresh(r)

    seed = {
        "r_with": r_with.id,
        "r_without": r_without.id,
        "r_other_ward": r_other_ward.id,
        "r_anon_ward": r_anon_ward.id,
    }
    db.close()

    yield seed

    db = SessionLocal()
    try:
        db.query(Report).filter(Report.id.in_(list(seed.values()))).delete(
            synchronize_session=False
        )
        db.commit()
    finally:
        db.close()


# ── a. create with a valid ward (both municipality and ward supplied) ──────────

def test_create_v2_with_valid_municipality_and_ward(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(municipality=VALID_MUNICIPALITY, ward=str(VALID_WARD)),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["municipality"] == VALID_MUNICIPALITY
    assert body["ward"] == VALID_WARD


# ── b. create without ward (neither municipality nor ward supplied) ─────────────

def test_create_v2_without_municipality_or_ward(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["municipality"] is None
    assert body["ward"] is None


# ── c. only municipality supplied — 400 ───────────────────────────────────────

def test_create_v2_only_municipality_400(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(municipality=VALID_MUNICIPALITY),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 400, resp.text
    assert resp.json()["detail"] == "Invalid ward."


# ── d. only ward supplied — 400 ────────────────────────────────────────────────

def test_create_v2_only_ward_400(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(ward=str(VALID_WARD)),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 400, resp.text
    assert resp.json()["detail"] == "Invalid ward."


# ── e. invalid ward value — 400 ────────────────────────────────────────────────

def test_create_v2_invalid_ward_above_max_400(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(municipality=VALID_MUNICIPALITY, ward=str(VALID_WARD_MAX + 1)),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 400, resp.text
    assert resp.json()["detail"] == "Invalid ward."


def test_create_v2_unknown_municipality_400(client, owner_token):
    resp = client.post(
        V2_URL,
        data=_v2_data(municipality=UNKNOWN_MUNICIPALITY, ward="1"),
        files=_v2_files(),
        headers=auth(owner_token),
    )
    assert resp.status_code == 400, resp.text
    assert resp.json()["detail"] == "Invalid ward."


# ── f. GET list filtered by municipality only ──────────────────────────────────

def test_list_filter_by_municipality(client, wards_seed):
    resp = client.get(REPORTS_URL, params={"municipality": VALID_MUNICIPALITY, "limit": 100})
    assert resp.status_code == 200, resp.text
    items = resp.json()
    # All returned reports have the requested municipality
    for item in items:
        assert item["municipality"] == VALID_MUNICIPALITY
    ids = [item["id"] for item in items]
    # Both seeded non-anonymous reports with VALID_MUNICIPALITY appear
    assert wards_seed["r_with"] in ids
    assert wards_seed["r_other_ward"] in ids
    # Report without municipality is not in results
    assert wards_seed["r_without"] not in ids


# ── g. GET list filtered by municipality + ward ────────────────────────────────

def test_list_filter_by_municipality_and_ward(client, wards_seed):
    resp = client.get(
        REPORTS_URL,
        params={"municipality": VALID_MUNICIPALITY, "ward": str(VALID_WARD), "limit": 100},
    )
    assert resp.status_code == 200, resp.text
    items = resp.json()
    ids = [item["id"] for item in items]
    # r_with has ward=VALID_WARD
    assert wards_seed["r_with"] in ids
    # r_other_ward has ward=7, not VALID_WARD
    assert wards_seed["r_other_ward"] not in ids
    for item in items:
        assert item["municipality"] == VALID_MUNICIPALITY
        assert item["ward"] == VALID_WARD


# ── h. GET list with ward but no municipality — 400 ───────────────────────────

def test_list_ward_without_municipality_400(client):
    resp = client.get(REPORTS_URL, params={"ward": "1"})
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid ward."


# ── i. anonymous report not returned by public ward filter ────────────────────

def test_anonymous_report_not_returned_by_ward_filter(client, wards_seed):
    resp = client.get(
        REPORTS_URL,
        params={"municipality": VALID_MUNICIPALITY, "ward": str(VALID_WARD), "limit": 100},
    )
    assert resp.status_code == 200, resp.text
    ids = [item["id"] for item in resp.json()]
    assert wards_seed["r_anon_ward"] not in ids
