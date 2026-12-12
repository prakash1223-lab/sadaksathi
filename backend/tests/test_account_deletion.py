"""
Tests for account deletion: Review and CustomSosContact FK fix,
orphan flag cleanup, and that other users' data is untouched.
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from models.user import User  # noqa: E402
from models.report import Report  # noqa: E402
from models.review import Review  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.comment import Comment  # noqa: E402
from models.sos_contact import CustomSosContact  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name, phone):
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@del.test",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _create_fixed_report(reporter_id, title="Fixed report for review"):
    db = SessionLocal()
    try:
        r = Report(
            title=title,
            description="A fixed road pothole",
            latitude=28.0,
            longitude=84.0,
            area_name="Test Ward",
            severity="minor",
            status="fixed",
            category="roads",
            subcategory="pothole",
            reporter_id=reporter_id,
            upvotes=0,
            is_anonymous=True,
            is_hidden=False,
        )
        db.add(r)
        db.commit()
        db.refresh(r)
        return r.id
    finally:
        db.close()


def _create_review(user_id, report_id, rating=4, content="Great fix!"):
    db = SessionLocal()
    try:
        rv = Review(
            rating=rating,
            content=content,
            report_id=report_id,
            user_id=user_id,
        )
        db.add(rv)
        db.commit()
        db.refresh(rv)
        return rv.id
    finally:
        db.close()


def _create_sos_contact(user_id):
    db = SessionLocal()
    try:
        c = CustomSosContact(user_id=user_id, name="Emergency", number="100")
        db.add(c)
        db.commit()
        db.refresh(c)
        return c.id
    finally:
        db.close()


def _create_comment_on_report(user_id, report_id, content="A comment on this report"):
    db = SessionLocal()
    try:
        c = Comment(
            content=content,
            report_id=report_id,
            user_id=user_id,
            is_hidden=False,
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        return c.id
    finally:
        db.close()


def _create_flag(flagger_id, target_type, target_id, reason="spam"):
    db = SessionLocal()
    try:
        f = Flag(
            flagger_id=flagger_id,
            target_type=target_type,
            target_id=target_id,
            reason=reason,
            status="open",
        )
        db.add(f)
        db.commit()
        db.refresh(f)
        return f.id
    finally:
        db.close()


def _get_user(user_id):
    db = SessionLocal()
    try:
        return db.query(User).filter(User.id == user_id).first()
    finally:
        db.close()


def _get_review(review_id):
    db = SessionLocal()
    try:
        return db.query(Review).filter(Review.id == review_id).first()
    finally:
        db.close()


def _get_sos_contact(contact_id):
    db = SessionLocal()
    try:
        return db.query(CustomSosContact).filter(CustomSosContact.id == contact_id).first()
    finally:
        db.close()


def _get_flag(flag_id):
    db = SessionLocal()
    try:
        return db.query(Flag).filter(Flag.id == flag_id).first()
    finally:
        db.close()


# ── B.1 / B.4: Main deletion test ────────────────────────────────────────────

def test_delete_account_with_review_and_sos_contact(client):
    """
    B.1 (pre-fix this would fail) / B.4 (post-fix assertions):
    A user with a Review and a CustomSosContact can delete their account.
    After deletion:
    - the user is gone
    - their review is gone
    - their sos contact is gone
    - flags targeting other users' comments on their reports are gone
    - other users' data (the report owner, the commenter) is untouched
    """
    # Setup: two helper users
    report_owner_id = _create_user("ReportOwnerDel", "9888700001")
    target_user_id = _create_user("TargetUserDel", "9888700002")
    commenter_id = _create_user("CommenterDel", "9888700003")
    flagger_id = _create_user("FlaggerDel", "9888700004")

    # Create a fixed report owned by report_owner (target_user will review it)
    fixed_report_id = _create_fixed_report(report_owner_id)

    # target_user creates a review on the fixed report
    review_id = _create_review(target_user_id, fixed_report_id)

    # target_user also saves a custom SOS contact
    sos_id = _create_sos_contact(target_user_id)

    # target_user owns another report; a 3rd user comments on it
    # and a 4th user flags that comment → orphan flag test
    target_report_id = _create_fixed_report(target_user_id, "Target users own report")
    # Make a simple pending report for target_user (we also need to test comment flags)
    db = SessionLocal()
    try:
        pending = Report(
            title="Target pending report",
            description="Pending report",
            latitude=28.1,
            longitude=84.1,
            area_name="Some Area",
            severity="minor",
            status="pending",
            category="roads",
            subcategory="pothole",
            reporter_id=target_user_id,
            upvotes=0,
            is_anonymous=True,
            is_hidden=False,
        )
        db.add(pending)
        db.commit()
        db.refresh(pending)
        pending_report_id = pending.id
    finally:
        db.close()

    # Another user comments on target_user's pending report
    other_comment_id = _create_comment_on_report(commenter_id, pending_report_id)

    # A flagger flags that comment
    orphan_flag_id = _create_flag(flagger_id, "comment", other_comment_id)

    # Confirm everything exists
    assert _get_user(target_user_id) is not None
    assert _get_review(review_id) is not None
    assert _get_sos_contact(sos_id) is not None
    assert _get_flag(orphan_flag_id) is not None

    # Delete target_user's account
    target_token = create_access_token({"sub": str(target_user_id)})
    resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(target_token),
    )
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"

    # B.4 assertions
    assert _get_user(target_user_id) is None, "User should be deleted"
    assert _get_review(review_id) is None, "Review should be deleted"
    assert _get_sos_contact(sos_id) is None, "SOS contact should be deleted"
    assert _get_flag(orphan_flag_id) is None, "Orphan flag on other user's comment should be deleted"

    # Other users' data untouched
    assert _get_user(report_owner_id) is not None, "Report owner should still exist"
    assert _get_user(commenter_id) is not None, "Commenter should still exist"
    assert _get_user(flagger_id) is not None, "Flagger should still exist"
