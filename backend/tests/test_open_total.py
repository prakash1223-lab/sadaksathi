"""
Tests for the open_total fix in GET /api/admin/flags.

An orphan open flag (target comment does not exist) must NOT be counted
in open_total and must NOT appear in the items list.
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.user import User  # noqa: E402
from core.security import hash_password  # noqa: E402


ADMIN_FLAGS_URL = "/api/admin/flags"


def _create_flagger():
    db = SessionLocal()
    try:
        u = User(
            name="OrphanFlagger",
            phone="9766600001",
            email="orphan@test.com",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _create_flagger2():
    db = SessionLocal()
    try:
        u = User(
            name="OrphanFlagger2",
            phone="9766600002",
            email="orphan2@test.com",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _insert_orphan_flag(flagger_id, nonexistent_comment_id=999999):
    """Insert a Flag row directly with a target_id that does not exist in comments."""
    db = SessionLocal()
    try:
        f = Flag(
            flagger_id=flagger_id,
            target_type="comment",
            target_id=nonexistent_comment_id,
            reason="spam",
            status="open",
        )
        db.add(f)
        db.commit()
        db.refresh(f)
        return f.id
    finally:
        db.close()


def test_open_total_excludes_orphan_flag(client, admin_token):
    """open_total must not count a flag whose target comment does not exist."""
    flagger_id = _create_flagger()
    orphan_target_id = 9999901  # a comment id that certainly does not exist

    # Insert the orphan flag
    orphan_flag_id = _insert_orphan_flag(flagger_id, nonexistent_comment_id=orphan_target_id)

    # Get the current open_total BEFORE inserting the orphan (baseline)
    # Actually, we inserted it already, so we check that the response does
    # not count it.
    resp = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    assert resp.status_code == 200
    data = resp.json()

    # open_total must NOT include the orphan
    assert "open_total" in data
    # Verify the orphan target is NOT in items
    orphan_items = [
        item for item in data["items"]
        if item["target_type"] == "comment" and item["target_id"] == orphan_target_id
    ]
    assert len(orphan_items) == 0, (
        f"Orphan flag for non-existent comment {orphan_target_id} appeared in items"
    )


def test_open_total_does_not_count_orphan(client, admin_token):
    """
    With a known orphan flag in the DB, open_total equals what it would be
    if only real targets were counted (i.e., the orphan does not inflate it).
    """
    flagger_id = _create_flagger2()
    orphan_target_id = 9999902

    # Get open_total before adding the orphan
    resp_before = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    total_before = resp_before.json()["open_total"]

    # Insert orphan flag
    _insert_orphan_flag(flagger_id, nonexistent_comment_id=orphan_target_id)

    # Get open_total after adding the orphan
    resp_after = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    total_after = resp_after.json()["open_total"]

    # open_total must be unchanged (orphan not counted)
    assert total_after == total_before, (
        f"open_total changed from {total_before} to {total_after} after inserting orphan flag"
    )
