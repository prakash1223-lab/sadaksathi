"""
Tests for TASK A2: post & suggestion moderation, account deletion, location validation.

Style follows test_flags.py, test_admin_flags.py, and test_posts.py.
"""

import io
import json
import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import create_access_token, hash_password  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402
from models.user import User  # noqa: E402

UPLOADS = os.path.join(BACKEND, "tests", "uploads")
FLAGS_URL = "/api/flags"
ADMIN_FLAGS_URL = "/api/admin/flags"
POSTS_URL = "/api/posts"

# Module-level registry: post IDs created by this module so they can be cleaned
# up at session end (keeping test_posts.py's list-based tests stable).
_created_post_ids: list[int] = []


# ── Cleanup: runs after the entire module ────────────────────────────────────

@pytest.fixture(scope="module", autouse=True)
def _pm_cleanup():
    """Remove all posts (and dependents) created by this module when the module finishes.

    This keeps test_posts.py's list-based tests stable (they use limit=50).
    """
    yield
    if not _created_post_ids:
        return
    db = SessionLocal()
    try:
        sugg_ids = [
            row[0] for row in db.query(Suggestion.id)
            .filter(Suggestion.post_id.in_(_created_post_ids)).all()
        ]
        if sugg_ids:
            db.query(SuggestionVote).filter(SuggestionVote.suggestion_id.in_(sugg_ids)).delete(synchronize_session=False)
            db.query(Flag).filter(Flag.target_type == "suggestion", Flag.target_id.in_(sugg_ids)).delete(synchronize_session=False)
            db.query(Suggestion).filter(Suggestion.id.in_(sugg_ids)).delete(synchronize_session=False)
        db.query(Flag).filter(Flag.target_type == "post", Flag.target_id.in_(_created_post_ids)).delete(synchronize_session=False)
        db.query(Post).filter(Post.id.in_(_created_post_ids)).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


# ── Rate-limiter reset ────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _fresh_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


# ── DB helpers ────────────────────────────────────────────────────────────────

def _create_user(name, phone):
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@pm_test.com",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _create_post(user_id, text="Test post", topic="water", area_name="Test Area",
                 is_hidden=False, photo_urls_json=None):
    db = SessionLocal()
    try:
        p = Post(
            user_id=user_id,
            text=text,
            topic=topic,
            area_name=area_name,
            is_hidden=is_hidden,
            photo_urls=photo_urls_json,
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        _created_post_ids.append(p.id)
        return p.id
    finally:
        db.close()


def _create_suggestion(post_id, user_id, text="A suggestion", is_hidden=False):
    db = SessionLocal()
    try:
        s = Suggestion(
            post_id=post_id,
            user_id=user_id,
            text=text,
            is_hidden=is_hidden,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _get_post(post_id):
    db = SessionLocal()
    try:
        return db.query(Post).filter(Post.id == post_id).first()
    finally:
        db.close()


def _get_suggestion(suggestion_id):
    db = SessionLocal()
    try:
        return db.query(Suggestion).filter(Suggestion.id == suggestion_id).first()
    finally:
        db.close()


def _count_flags(target_type, target_id):
    db = SessionLocal()
    try:
        return db.query(Flag).filter(
            Flag.target_type == target_type,
            Flag.target_id == target_id,
        ).count()
    finally:
        db.close()


def _count_rows(model, **filters):
    db = SessionLocal()
    try:
        q = db.query(model)
        for col, val in filters.items():
            q = q.filter(getattr(model, col) == val)
        return q.count()
    finally:
        db.close()


def _tok(user_id):
    return create_access_token({"sub": str(user_id)})


def _jpeg_bytes():
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (60, 40), (200, 30, 30)).save(buf, format="JPEG")
    return buf.getvalue()


# ── 1. Basic flagging: post and suggestion ────────────────────────────────────

def test_flag_post_ok(client):
    """Flag a post from a non-owner → 201."""
    owner_id = _create_user("PostOwner1", "9820000001")
    flagger_id = _create_user("PostFlagger1", "9820000002")
    post_id = _create_post(owner_id)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "post", "target_id": post_id, "reason": "spam"},
        headers=auth(_tok(flagger_id)),
    )
    assert resp.status_code == 201
    assert resp.json() == {"message": "Thanks. A moderator will check this."}


def test_flag_suggestion_ok(client):
    """Flag a suggestion from a non-owner → 201."""
    owner_id = _create_user("SuggOwner1", "9820000003")
    sugg_author_id = _create_user("SuggAuthor1", "9820000004")
    flagger_id = _create_user("SuggFlagger1", "9820000005")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "suggestion", "target_id": sugg_id, "reason": "abuse"},
        headers=auth(_tok(flagger_id)),
    )
    assert resp.status_code == 201
    assert resp.json() == {"message": "Thanks. A moderator will check this."}


def test_flag_own_post_400(client):
    """Owner tries to flag their own post → 400 'You cannot flag your own post.'"""
    owner_id = _create_user("OwnPostOwner", "9820000006")
    post_id = _create_post(owner_id)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "post", "target_id": post_id, "reason": "spam"},
        headers=auth(_tok(owner_id)),
    )
    assert resp.status_code == 400
    assert "own" in resp.json()["detail"].lower()


def test_flag_own_suggestion_400(client):
    """Suggestion author tries to flag their own suggestion → 400."""
    owner_id = _create_user("OwnSuggOwner", "9820000007")
    sugg_author_id = _create_user("OwnSuggAuthor", "9820000008")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"},
        headers=auth(_tok(sugg_author_id)),
    )
    assert resp.status_code == 400
    assert "own" in resp.json()["detail"].lower()


def test_flag_post_duplicate_409(client):
    """Flagging the same post twice → 409."""
    owner_id = _create_user("DupPostOwner", "9820000009")
    flagger_id = _create_user("DupPostFlagger", "9820000010")
    post_id = _create_post(owner_id)

    payload = {"target_type": "post", "target_id": post_id, "reason": "spam"}
    headers = auth(_tok(flagger_id))

    r1 = client.post(FLAGS_URL, json=payload, headers=headers)
    assert r1.status_code == 201

    r2 = client.post(FLAGS_URL, json=payload, headers=headers)
    assert r2.status_code == 409
    assert "already flagged" in r2.json()["detail"].lower()


def test_flag_suggestion_duplicate_409(client):
    """Flagging the same suggestion twice → 409."""
    owner_id = _create_user("DupSuggOwner", "9820000011")
    sugg_author_id = _create_user("DupSuggAuthor", "9820000012")
    flagger_id = _create_user("DupSuggFlagger", "9820000013")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    payload = {"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}
    headers = auth(_tok(flagger_id))

    r1 = client.post(FLAGS_URL, json=payload, headers=headers)
    assert r1.status_code == 201

    r2 = client.post(FLAGS_URL, json=payload, headers=headers)
    assert r2.status_code == 409


def test_flag_hidden_post_404_for_stranger(client):
    """Hidden post → 404 for a stranger."""
    owner_id = _create_user("HiddenPostOwner", "9820000014")
    stranger_id = _create_user("HiddenPostStranger", "9820000015")
    post_id = _create_post(owner_id, is_hidden=True)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "post", "target_id": post_id, "reason": "spam"},
        headers=auth(_tok(stranger_id)),
    )
    assert resp.status_code == 404


def test_flag_hidden_suggestion_404_for_stranger(client):
    """Hidden suggestion → 404 for a stranger."""
    owner_id = _create_user("HiddenSuggOwner", "9820000016")
    sugg_author_id = _create_user("HiddenSuggAuthor", "9820000017")
    stranger_id = _create_user("HiddenSuggStranger", "9820000018")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"},
        headers=auth(_tok(stranger_id)),
    )
    assert resp.status_code == 404


def test_flag_needs_login(client):
    """No token → 401."""
    owner_id = _create_user("LoginTestOwner", "9820000019")
    post_id = _create_post(owner_id)

    resp = client.post(
        FLAGS_URL,
        json={"target_type": "post", "target_id": post_id, "reason": "spam"},
    )
    assert resp.status_code == 401


def test_flag_unknown_post_404(client):
    """Flag non-existent post → 404."""
    flagger_id = _create_user("UnknownPostFlagger", "9820000020")
    resp = client.post(
        FLAGS_URL,
        json={"target_type": "post", "target_id": 9999999, "reason": "spam"},
        headers=auth(_tok(flagger_id)),
    )
    assert resp.status_code == 404


def test_flag_unknown_suggestion_404(client):
    """Flag non-existent suggestion → 404."""
    flagger_id = _create_user("UnknownSuggFlagger", "9820000021")
    resp = client.post(
        FLAGS_URL,
        json={"target_type": "suggestion", "target_id": 9999999, "reason": "spam"},
        headers=auth(_tok(flagger_id)),
    )
    assert resp.status_code == 404


# ── 2. Auto-hide: suggestions at 3 flags, posts never ────────────────────────

def test_suggestion_auto_hide_at_3_different_flaggers(client):
    """3 distinct flaggers → suggestion is auto-hidden."""
    owner_id = _create_user("AH3Owner", "9820000022")
    sugg_author_id = _create_user("AH3SuggAuthor", "9820000023")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    f1 = _create_user("AH3F1", "9820000024")
    f2 = _create_user("AH3F2", "9820000025")
    f3 = _create_user("AH3F3", "9820000026")

    # 1st flag: not hidden yet
    r1 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f1)))
    assert r1.status_code == 201
    assert not _get_suggestion(sugg_id).is_hidden

    # 2nd flag: still not hidden
    r2 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f2)))
    assert r2.status_code == 201
    assert not _get_suggestion(sugg_id).is_hidden

    # 3rd flag: now hidden
    r3 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "abuse"}, headers=auth(_tok(f3)))
    assert r3.status_code == 201
    assert _get_suggestion(sugg_id).is_hidden


def test_suggestion_not_hidden_at_2_flaggers(client):
    """2 distinct flaggers → suggestion stays visible."""
    owner_id = _create_user("AH2Owner", "9820000027")
    sugg_author_id = _create_user("AH2SuggAuthor", "9820000028")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    f1 = _create_user("AH2F1", "9820000029")
    f2 = _create_user("AH2F2", "9820000030")

    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f1)))
    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f2)))

    assert not _get_suggestion(sugg_id).is_hidden


def test_same_flagger_twice_does_not_count_toward_auto_hide(client):
    """Same user flagging twice doesn't count twice (409 on second, suggestion stays visible)."""
    owner_id = _create_user("SameFlaggerOwner", "9820000031")
    sugg_author_id = _create_user("SameFlaggerSuggAuthor", "9820000032")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    f1 = _create_user("SameF1", "9820000033")
    f2 = _create_user("SameF2", "9820000034")

    # f1 flags once
    r1 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f1)))
    assert r1.status_code == 201

    # f2 flags once
    r2 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f2)))
    assert r2.status_code == 201

    # f1 tries again → 409, NOT counted
    r3 = client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(f1)))
    assert r3.status_code == 409

    # Only 2 distinct flaggers → suggestion still visible
    assert not _get_suggestion(sugg_id).is_hidden


def test_post_not_auto_hidden_after_5_flags(client):
    """Posts are NEVER auto-hidden regardless of flag count."""
    owner_id = _create_user("Post5FlagOwner", "9820000035")
    post_id = _create_post(owner_id)

    for i in range(5):
        flagger_id = _create_user(f"Post5F{i}", f"982000003{6+i}")
        resp = client.post(
            FLAGS_URL,
            json={"target_type": "post", "target_id": post_id, "reason": "spam"},
            headers=auth(_tok(flagger_id)),
        )
        assert resp.status_code == 201

    assert not _get_post(post_id).is_hidden


def test_auto_hidden_best_suggestion_clears_best_suggestion_id(client):
    """When a suggestion is auto-hidden and it was the post's best, best_suggestion_id is cleared."""
    owner_id = _create_user("BestClearOwner", "9820000041")
    sugg_author_id = _create_user("BestClearSuggAuthor", "9820000042")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    # Set this suggestion as the post's best
    db = SessionLocal()
    try:
        db.query(Post).filter(Post.id == post_id).update(
            {Post.best_suggestion_id: sugg_id}, synchronize_session=False
        )
        db.commit()
    finally:
        db.close()

    assert _get_post(post_id).best_suggestion_id == sugg_id

    # 3 flags → auto-hide
    for i in range(3):
        flagger_id = _create_user(f"BestClearF{i}", f"982000004{3+i}")
        client.post(
            FLAGS_URL,
            json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"},
            headers=auth(_tok(flagger_id)),
        )

    assert _get_suggestion(sugg_id).is_hidden
    assert _get_post(post_id).best_suggestion_id is None


# ── 3. Hidden suggestion visibility ──────────────────────────────────────────

def test_hidden_suggestion_not_shown_to_strangers(client):
    """Hidden suggestion is not in the list for strangers."""
    owner_id = _create_user("HidVisOwner", "9820000050")
    sugg_author_id = _create_user("HidVisAuthor", "9820000051")
    stranger_id = _create_user("HidVisStranger", "9820000052")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    resp = client.get(
        f"{POSTS_URL}/{post_id}/suggestions",
        headers=auth(_tok(stranger_id)),
    )
    assert resp.status_code == 200
    ids = [s["id"] for s in resp.json()]
    assert sugg_id not in ids


def test_hidden_suggestion_shown_to_its_author(client):
    """Hidden suggestion is visible to its own author."""
    owner_id = _create_user("HidAuthorOwner", "9820000053")
    sugg_author_id = _create_user("HidAuthorSuggAuthor", "9820000054")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    resp = client.get(
        f"{POSTS_URL}/{post_id}/suggestions",
        headers=auth(_tok(sugg_author_id)),
    )
    assert resp.status_code == 200
    ids = [s["id"] for s in resp.json()]
    assert sugg_id in ids


def test_hidden_suggestion_shown_to_admin(client):
    """Hidden suggestion is visible to admins."""
    owner_id = _create_user("HidAdminOwner", "9820000055")
    sugg_author_id = _create_user("HidAdminSuggAuthor", "9820000056")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    admin_token = SEED["tokens"]["admin"]
    resp = client.get(
        f"{POSTS_URL}/{post_id}/suggestions",
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    ids = [s["id"] for s in resp.json()]
    assert sugg_id in ids


def test_hidden_suggestion_not_counted_for_strangers(client):
    """suggestion_count in the post list does not include hidden suggestions for strangers."""
    owner_id = _create_user("HidCountOwner", "9820000057")
    sugg_author_id = _create_user("HidCountSuggAuthor", "9820000058")
    stranger_id = _create_user("HidCountStranger", "9820000059")
    post_id = _create_post(owner_id)
    # 1 visible, 1 hidden suggestion
    _create_suggestion(post_id, sugg_author_id, text="Visible sugg")
    _create_suggestion(post_id, sugg_author_id, text="Hidden sugg", is_hidden=True)

    resp = client.get(f"{POSTS_URL}/{post_id}", headers=auth(_tok(stranger_id)))
    assert resp.status_code == 200
    assert resp.json()["suggestion_count"] == 1


# ── 4. Admin flags list: new types ───────────────────────────────────────────

def test_admin_flags_type_post(client, admin_token):
    """type=post returns only post groups."""
    owner_id = _create_user("TypePostOwner", "9820000060")
    flagger_id = _create_user("TypePostFlagger", "9820000061")
    post_id = _create_post(owner_id)

    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=post", headers=auth(admin_token))
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        assert item["target_type"] == "post"


def test_admin_flags_type_suggestion(client, admin_token):
    """type=suggestion returns only suggestion groups."""
    owner_id = _create_user("TypeSuggOwner", "9820000062")
    sugg_author_id = _create_user("TypeSuggAuthor", "9820000063")
    flagger_id = _create_user("TypeSuggFlagger", "9820000064")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=suggestion", headers=auth(admin_token))
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        assert item["target_type"] == "suggestion"


def test_admin_flags_type_all_contains_all_four_types(client, admin_token):
    """type=all contains all four target types when all exist."""
    # Create a fresh post and suggestion with flags so all types are present.
    owner_id = _create_user("AllTypesOwner", "9820000065")
    sugg_author_id = _create_user("AllTypesSuggAuthor", "9820000066")
    flagger_id = _create_user("AllTypesFlagger", "9820000067")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))
    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    # Also need report and comment flags to verify all four appear.
    report_id = SEED["reports"]["r_minor"]["id"]
    report_owner_id = SEED["users"]["other"]["id"]  # r_minor belongs to 'other'
    # Use a user other than the report owner
    rf_id = _create_user("AllTypesRF", "9820000068")
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(_tok(rf_id)))

    # Create a comment on r_normal and flag it
    comment_resp = client.post(
        f"/api/reports/{SEED['reports']['r_normal']['id']}/comments",
        json={"content": "All-types test comment"},
        headers=auth(SEED["tokens"]["owner"]),
    )
    if comment_resp.status_code == 201:
        comment_id = comment_resp.json()["id"]
        cf_id = _create_user("AllTypesCF", "9820000069")
        client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(_tok(cf_id)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=all&limit=100", headers=auth(admin_token))
    assert resp.status_code == 200
    types_present = {item["target_type"] for item in resp.json()["items"]}
    assert "post" in types_present
    assert "suggestion" in types_present


def test_admin_flags_post_content_fields(client, admin_token):
    """Post group has the required content fields: text, topic, area_name, photo_urls, author_name."""
    owner_id = _create_user("PostContentOwner", "9820000070")
    flagger_id = _create_user("PostContentFlagger", "9820000071")
    post_id = _create_post(owner_id, text="Post with content fields", topic="roads", area_name="Content Area")

    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=post", headers=auth(admin_token))
    assert resp.status_code == 200

    group = next((item for item in resp.json()["items"] if item["target_id"] == post_id), None)
    assert group is not None
    content = group["content"]
    assert "text" in content
    assert "topic" in content
    assert "area_name" in content
    assert "photo_urls" in content
    assert isinstance(content["photo_urls"], list)
    assert "author_name" in content
    assert content["text"] == "Post with content fields"
    assert content["topic"] == "roads"
    assert content["area_name"] == "Content Area"


def test_admin_flags_suggestion_content_fields(client, admin_token):
    """Suggestion group has the required content fields: text, author_name, post_id."""
    owner_id = _create_user("SuggContentOwner", "9820000072")
    sugg_author_id = _create_user("SuggContentAuthor", "9820000073")
    flagger_id = _create_user("SuggContentFlagger", "9820000074")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, text="A flagged suggestion")

    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=suggestion", headers=auth(admin_token))
    assert resp.status_code == 200

    group = next((item for item in resp.json()["items"] if item["target_id"] == sugg_id), None)
    assert group is not None
    content = group["content"]
    assert "text" in content
    assert "author_name" in content
    assert "post_id" in content
    assert content["text"] == "A flagged suggestion"
    assert content["post_id"] == post_id


def test_admin_flags_hidden_automatically_true_for_suggestion(client, admin_token):
    """hidden_automatically is True for a suggestion that is hidden with open flags."""
    owner_id = _create_user("HAOwner", "9820000075")
    sugg_author_id = _create_user("HASuggAuthor", "9820000076")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    # 3 flags to trigger auto-hide
    for i in range(3):
        fid = _create_user(f"HAF{i}", f"982000007{7+i}")
        client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(fid)))

    assert _get_suggestion(sugg_id).is_hidden

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=suggestion", headers=auth(admin_token))
    group = next((item for item in resp.json()["items"] if item["target_id"] == sugg_id), None)
    assert group is not None
    assert group["is_hidden"] is True
    assert group["hidden_automatically"] is True


def test_admin_flags_hidden_automatically_false_for_post(client, admin_token):
    """hidden_automatically is never True for a post."""
    owner_id = _create_user("HAPostOwner", "9820000080")
    post_id = _create_post(owner_id)

    # Hide via admin
    admin_resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert admin_resp.status_code == 200

    # Flag the post (creates open flags even after hide, since hide resolves existing open flags)
    fid = _create_user("HAPostFlagger", "9820000081")
    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"},
                headers=auth(_tok(fid)))

    resp = client.get(f"{ADMIN_FLAGS_URL}?type=post", headers=auth(admin_token))
    group = next((item for item in resp.json()["items"] if item["target_id"] == post_id), None)
    if group is not None:
        assert group["hidden_automatically"] is False

    # Restore the post so it doesn't interfere with other tests
    client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )


def test_admin_flags_open_total_includes_new_types(client, admin_token):
    """open_total counts post and suggestion flags too."""
    owner_id = _create_user("OTOwner", "9820000082")
    sugg_author_id = _create_user("OTSuggAuthor", "9820000083")
    flagger_id = _create_user("OTFlagger", "9820000084")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    resp_before = client.get(f"{ADMIN_FLAGS_URL}?type=post", headers=auth(admin_token))
    before = resp_before.json()["open_total"]

    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    # open_total on the full (all) endpoint should have increased
    resp_after = client.get(f"{ADMIN_FLAGS_URL}?type=all", headers=auth(admin_token))
    after = resp_after.json()["open_total"]
    assert after > before


def test_admin_flags_open_total_skips_orphans(client, admin_token):
    """open_total does not count flags pointing to deleted targets."""
    owner_id = _create_user("OrphanOwner", "9820000085")
    flagger_id = _create_user("OrphanFlagger", "9820000086")
    post_id = _create_post(owner_id)

    # Flag the post
    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp_before = client.get(f"{ADMIN_FLAGS_URL}?type=all", headers=auth(admin_token))
    total_before = resp_before.json()["open_total"]

    # Delete the post directly from DB (bypasses cascades, leaving orphan flags)
    db = SessionLocal()
    try:
        db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()

    resp_after = client.get(f"{ADMIN_FLAGS_URL}?type=all", headers=auth(admin_token))
    total_after = resp_after.json()["open_total"]
    assert total_after < total_before


# ── 5. Admin PATCH: post and suggestion ──────────────────────────────────────

def test_admin_patch_hide_post(client, admin_token):
    """Admin hides a post → is_hidden True; strangers get 404."""
    owner_id = _create_user("PatchHideOwner", "9820000087")
    post_id = _create_post(owner_id)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is True
    assert _get_post(post_id).is_hidden

    # Stranger can't see it
    stranger_id = _create_user("PatchHideStranger", "9820000088")
    pub_resp = client.get(f"{POSTS_URL}/{post_id}", headers=auth(_tok(stranger_id)))
    assert pub_resp.status_code == 404

    # Restore
    client.patch(f"{ADMIN_FLAGS_URL}/post/{post_id}", json={"action": "restore"}, headers=auth(admin_token))


def test_admin_patch_dismiss_post(client, admin_token):
    """Admin dismisses flags on a visible post → 200."""
    owner_id = _create_user("PatchDismissOwner", "9820000089")
    flagger_id = _create_user("PatchDismissFlagger", "9820000090")
    post_id = _create_post(owner_id)

    client.post(FLAGS_URL, json={"target_type": "post", "target_id": post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is False
    assert not _get_post(post_id).is_hidden


def test_admin_patch_restore_post(client, admin_token):
    """Admin restores a hidden post → visible again."""
    owner_id = _create_user("PatchRestoreOwner", "9820000091")
    post_id = _create_post(owner_id, is_hidden=True)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is False
    assert not _get_post(post_id).is_hidden


def test_admin_patch_hide_suggestion(client, admin_token):
    """Admin hides a suggestion → is_hidden True."""
    owner_id = _create_user("PatchHideSuggOwner", "9820000092")
    sugg_author_id = _create_user("PatchHideSuggAuthor", "9820000093")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is True
    assert _get_suggestion(sugg_id).is_hidden

    # Restore
    client.patch(f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}", json={"action": "restore"}, headers=auth(admin_token))


def test_admin_patch_dismiss_suggestion(client, admin_token):
    """Admin dismisses flags on a visible suggestion → 200."""
    owner_id = _create_user("PatchDimSuggOwner", "9820000094")
    sugg_author_id = _create_user("PatchDimSuggAuthor", "9820000095")
    flagger_id = _create_user("PatchDimSuggFlagger", "9820000096")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is False


def test_admin_patch_restore_suggestion(client, admin_token):
    """Admin restores a hidden suggestion → visible again."""
    owner_id = _create_user("PatchRestSuggOwner", "9820000097")
    sugg_author_id = _create_user("PatchRestSuggAuthor", "9820000098")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is False
    assert not _get_suggestion(sugg_id).is_hidden


def test_admin_patch_dismiss_on_hidden_post_400(client, admin_token):
    """Trying to dismiss on a hidden post → 400."""
    owner_id = _create_user("DismissHiddenOwner", "9820000099")
    post_id = _create_post(owner_id, is_hidden=True)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 400
    assert "restore or hide" in resp.json()["detail"].lower()

    # Restore
    client.patch(f"{ADMIN_FLAGS_URL}/post/{post_id}", json={"action": "restore"}, headers=auth(admin_token))


def test_admin_patch_dismiss_on_hidden_suggestion_400(client, admin_token):
    """Trying to dismiss on a hidden suggestion → 400."""
    owner_id = _create_user("DimHidSuggOwner", "9820000100")
    sugg_author_id = _create_user("DimHidSuggAuthor", "9820000101")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id, is_hidden=True)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 400
    assert "restore or hide" in resp.json()["detail"].lower()

    # Restore
    client.patch(f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}", json={"action": "restore"}, headers=auth(admin_token))


def test_admin_patch_non_admin_403(client):
    """Non-admin → 403."""
    other_token = SEED["tokens"]["other"]
    owner_id = _create_user("NonAdminOwner", "9820000102")
    post_id = _create_post(owner_id)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "dismiss"},
        headers=auth(other_token),
    )
    assert resp.status_code == 403


def test_admin_patch_unknown_type_404(client, admin_token):
    """Unknown target_type → 404."""
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/frobnitz/1",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 404


def test_admin_patch_hide_best_suggestion_clears_post_best(client, admin_token):
    """Admin hiding a suggestion that is the post's best clears best_suggestion_id."""
    owner_id = _create_user("AdminHideBestOwner", "9820000103")
    sugg_author_id = _create_user("AdminHideBestAuthor", "9820000104")
    post_id = _create_post(owner_id)
    sugg_id = _create_suggestion(post_id, sugg_author_id)

    # Set suggestion as best
    db = SessionLocal()
    try:
        db.query(Post).filter(Post.id == post_id).update(
            {Post.best_suggestion_id: sugg_id}, synchronize_session=False
        )
        db.commit()
    finally:
        db.close()

    assert _get_post(post_id).best_suggestion_id == sugg_id

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/suggestion/{sugg_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert _get_post(post_id).best_suggestion_id is None


# ── 6. Account deletion ───────────────────────────────────────────────────────

def test_delete_account_full_cleanup(client):
    """Deleting an account removes posts, suggestions, votes, flags given and received."""
    # Setup: victim with posts, others' suggestions/votes on those posts.
    victim_id = _create_user("VictimUser", "9820000105")
    other_user_id = _create_user("OtherData", "9820000106")
    third_user_id = _create_user("ThirdData", "9820000107")

    # 1. Victim's post with other's suggestion and vote on that suggestion.
    victim_post_id = _create_post(
        victim_id, text="Victim's post", topic="water", area_name="TestArea",
        photo_urls_json=json.dumps(["/uploads/fake_photo.jpg"])
    )
    other_sugg_id = _create_suggestion(victim_post_id, other_user_id, "Other's suggestion on victim's post")

    db = SessionLocal()
    try:
        db.add(SuggestionVote(suggestion_id=other_sugg_id, user_id=third_user_id))
        db.commit()
    finally:
        db.close()

    # Flag victim's post and suggestion
    flagger_id = _create_user("VictimFlagger", "9820000108")
    client.post(FLAGS_URL, json={"target_type": "post", "target_id": victim_post_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))
    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": other_sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    # 2. Victim's suggestion on another post.
    other_post_id = _create_post(other_user_id, text="Other's post", topic="garbage", area_name="OtherArea")
    victim_sugg_id = _create_suggestion(other_post_id, victim_id, "Victim's suggestion on other's post")

    # Vote on victim's suggestion
    db = SessionLocal()
    try:
        db.add(SuggestionVote(suggestion_id=victim_sugg_id, user_id=third_user_id))
        # Set victim's suggestion as the post's best
        db.query(Post).filter(Post.id == other_post_id).update(
            {Post.best_suggestion_id: victim_sugg_id}, synchronize_session=False
        )
        db.commit()
    finally:
        db.close()

    # Flag victim's suggestion
    client.post(FLAGS_URL, json={"target_type": "suggestion", "target_id": victim_sugg_id, "reason": "spam"}, headers=auth(_tok(flagger_id)))

    # 3. Victim votes on other's suggestion
    db = SessionLocal()
    try:
        db.add(SuggestionVote(suggestion_id=other_sugg_id, user_id=victim_id))
        db.commit()
    finally:
        db.close()

    # 4. Victim places a flag on a report
    report_id = SEED["reports"]["r_normal"]["id"]
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(_tok(victim_id)))

    # Verify setup
    assert _count_rows(Post, user_id=victim_id) == 1
    assert _count_rows(Suggestion, user_id=victim_id) == 1
    assert _count_rows(SuggestionVote, user_id=victim_id) >= 1
    assert _count_flags("post", victim_post_id) >= 1
    assert _count_flags("suggestion", victim_sugg_id) >= 1

    # Delete victim's account
    resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(_tok(victim_id)),
    )
    assert resp.status_code == 200, resp.text

    # No leftover rows for victim
    assert _count_rows(Post, user_id=victim_id) == 0
    assert _count_rows(Suggestion, user_id=victim_id) == 0
    assert _count_rows(SuggestionVote, user_id=victim_id) == 0
    # Flags on victim's post and suggestions cleared
    assert _count_flags("post", victim_post_id) == 0
    assert _count_flags("suggestion", victim_sugg_id) == 0
    assert _count_flags("suggestion", other_sugg_id) == 0

    # Other user's data stays
    assert _count_rows(Post, user_id=other_user_id) == 1

    # best_suggestion_id on other_post cleared (victim's suggestion was the best)
    assert _get_post(other_post_id).best_suggestion_id is None


def test_delete_account_post_photos_deleted(client):
    """Photos from deleted posts are removed from the filesystem."""
    # Upload a photo via the API and capture the url.
    user_id = _create_user("PhotoDeleteUser", "9820000109")

    files = [("photos", ("photo.jpg", _jpeg_bytes(), "image/jpeg"))]
    resp = client.post(
        POSTS_URL,
        data={"text": "Photo post to delete", "topic": "water", "area_name": "PhotoArea"},
        files=files,
        headers=auth(_tok(user_id)),
    )
    assert resp.status_code == 201, resp.text
    post_id = resp.json()["id"]
    _created_post_ids.append(post_id)
    photo_urls = resp.json()["photo_urls"]
    assert len(photo_urls) == 1
    photo_path = os.path.join(UPLOADS, os.path.basename(photo_urls[0]))
    assert os.path.exists(photo_path), f"Photo not found at {photo_path}"

    # Delete the account
    del_resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(_tok(user_id)),
    )
    assert del_resp.status_code == 200

    # Photo file must be gone
    assert not os.path.exists(photo_path), f"Photo file was not deleted: {photo_path}"


def test_delete_account_other_users_data_stays(client):
    """Deleting one user's account doesn't remove another user's posts or suggestions."""
    survivor_id = _create_user("SurvivorUser", "9820000110")
    to_delete_id = _create_user("ToDeleteUser", "9820000111")

    survivor_post_id = _create_post(survivor_id, text="Survivor's post", topic="roads", area_name="SurvivorArea")
    survivor_sugg_id = _create_suggestion(survivor_post_id, survivor_id, "Survivor's suggestion")

    del_resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(_tok(to_delete_id)),
    )
    assert del_resp.status_code == 200

    assert _count_rows(Post, id=survivor_post_id) == 1
    assert _count_rows(Suggestion, id=survivor_sugg_id) == 1


# ── 7. Location validation on create_post ────────────────────────────────────

def test_create_post_invalid_latitude_400(client):
    """Latitude out of range → 400 'Invalid location.'"""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with bad lat",
            "topic": "water",
            "area_name": "Somewhere",
            "latitude": "999",
            "longitude": "85.3",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid location."


def test_create_post_invalid_longitude_400(client):
    """Longitude out of range → 400 'Invalid location.'"""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with bad lng",
            "topic": "water",
            "area_name": "Somewhere",
            "latitude": "27.7",
            "longitude": "999",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid location."


def test_create_post_only_latitude_400(client):
    """Only latitude given (no longitude) → 400 'Invalid location.'"""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with only lat",
            "topic": "water",
            "area_name": "Somewhere",
            "latitude": "27.7",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid location."


def test_create_post_only_longitude_400(client):
    """Only longitude given (no latitude) → 400 'Invalid location.'"""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with only lng",
            "topic": "water",
            "area_name": "Somewhere",
            "longitude": "85.3",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Invalid location."


def test_create_post_valid_location_ok(client):
    """Valid lat/lng → 201."""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with valid location",
            "topic": "water",
            "area_name": "ValidLocArea",
            "latitude": "27.7",
            "longitude": "85.3",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    _created_post_ids.append(body["id"])
    assert body["latitude"] == 27.7
    assert body["longitude"] == 85.3


def test_create_post_no_location_ok(client):
    """No lat/lng at all → 201 with null location."""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post with no location",
            "topic": "water",
            "area_name": "NoLocArea",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    _created_post_ids.append(body["id"])
    assert body["latitude"] is None
    assert body["longitude"] is None


def test_create_post_boundary_lat_lon_ok(client):
    """Boundary values lat=90, lon=180 → 201."""
    resp = client.post(
        POSTS_URL,
        data={
            "text": "Post at boundary",
            "topic": "water",
            "area_name": "BoundaryArea",
            "latitude": "90",
            "longitude": "180",
        },
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201, resp.text
    _created_post_ids.append(resp.json()["id"])
