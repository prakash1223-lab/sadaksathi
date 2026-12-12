"""
Tests for POST /api/flags.

Uses the shared fixtures and SEED data from conftest.py.
"""

import os
import sys

import pytest
from sqlalchemy.orm import Session

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from models.flag import Flag  # noqa: E402


URL = "/api/flags"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_flag(flagger_id: int, target_type: str, target_id: int) -> Flag | None:
    db: Session = SessionLocal()
    try:
        return (
            db.query(Flag)
            .filter(
                Flag.flagger_id == flagger_id,
                Flag.target_type == target_type,
                Flag.target_id == target_id,
            )
            .first()
        )
    finally:
        db.close()


# ── Happy-path tests ──────────────────────────────────────────────────────────

def test_flag_report_as_other_user(client):
    """Flag a report belonging to 'owner' as 'other' → 201."""
    report_id = SEED["reports"]["r_normal"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "spam"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201
    assert resp.json() == {"message": "Thanks. A moderator will check this."}


def test_flag_comment(client):
    """Create a comment through the API, then flag it → 201."""
    report_id = SEED["reports"]["r_plain"]["id"]
    # Create a comment as 'owner'
    comment_resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "Flag target comment"},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert comment_resp.status_code == 201
    comment_id = comment_resp.json()["id"]

    # Flag it as 'other'
    resp = client.post(
        URL,
        json={"target_type": "comment", "target_id": comment_id, "reason": "abuse"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201
    assert resp.json() == {"message": "Thanks. A moderator will check this."}


# ── Duplicate flag ────────────────────────────────────────────────────────────

def test_flag_same_target_twice_returns_409(client):
    """Flagging the same target a second time → 409."""
    report_id = SEED["reports"]["r_lb1"]["id"]
    payload = {"target_type": "report", "target_id": report_id, "reason": "other"}
    headers = auth(SEED["tokens"]["other"])

    first = client.post(URL, json=payload, headers=headers)
    assert first.status_code == 201

    second = client.post(URL, json=payload, headers=headers)
    assert second.status_code == 409
    assert "already flagged" in second.json()["detail"].lower()


# ── Own content ───────────────────────────────────────────────────────────────

def test_flag_own_report_returns_400(client):
    """Owner tries to flag their own report → 400."""
    report_id = SEED["reports"]["r_normal"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "spam"},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert "own" in resp.json()["detail"].lower()


def test_flag_own_comment_returns_400(client):
    """User tries to flag their own comment → 400."""
    report_id = SEED["reports"]["r_blur"]["id"]
    # Create comment as 'admin'
    comment_resp = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": "My own comment to flag"},
        headers=auth(SEED["tokens"]["admin"]),
    )
    assert comment_resp.status_code == 201
    comment_id = comment_resp.json()["id"]

    # Admin tries to flag their own comment
    resp = client.post(
        URL,
        json={"target_type": "comment", "target_id": comment_id, "reason": "other"},
        headers=auth(SEED["tokens"]["admin"]),
    )
    assert resp.status_code == 400
    assert "own" in resp.json()["detail"].lower()


# ── Auth / validation ─────────────────────────────────────────────────────────

def test_no_login_returns_401(client):
    """Unauthenticated request → 401."""
    report_id = SEED["reports"]["r_normal"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "spam"},
    )
    assert resp.status_code == 401


def test_invalid_reason_returns_422(client):
    """Invalid reason value → 422 from Pydantic."""
    report_id = SEED["reports"]["r_normal"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "not_a_reason"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 422


def test_nonexistent_target_returns_404(client):
    """Flagging a report id that does not exist → 404."""
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": 999999, "reason": "spam"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 404


# ── Anonymous report privacy ──────────────────────────────────────────────────

def test_flag_anonymous_report_as_non_owner_returns_404(client):
    """Non-owner, non-admin trying to flag an anonymous report → 404."""
    report_id = SEED["reports"]["r_anon"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "spam"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 404


# ── Response body shape ───────────────────────────────────────────────────────

def test_response_body_has_only_message_key(client):
    """The 201 response contains exactly and only the 'message' key."""
    report_id = SEED["reports"]["r_hidename"]["id"]
    resp = client.post(
        URL,
        json={"target_type": "report", "target_id": report_id, "reason": "false_info"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201
    assert set(resp.json().keys()) == {"message"}


# ── DB row correctness ────────────────────────────────────────────────────────

def test_flag_row_stores_correct_reason_and_details(client):
    """The persisted Flag row has the correct reason and details."""
    report_id = SEED["reports"]["r_blur2"]["id"]
    other_id = SEED["users"]["other"]["id"]

    resp = client.post(
        URL,
        json={
            "target_type": "report",
            "target_id": report_id,
            "reason": "personal_info",
            "details": "  Contains phone number  ",
        },
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201

    flag = _get_flag(other_id, "report", report_id)
    assert flag is not None
    assert flag.reason == "personal_info"
    assert flag.details == "Contains phone number"   # whitespace stripped
