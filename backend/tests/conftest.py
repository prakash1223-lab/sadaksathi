"""
Shared pytest fixtures for the privacy-enforcement test suite.

Seeds a fresh sqlite database (before any app import) with:
  - owner        : privacy_show_name=True, privacy_blur_location=True,
                   privacy_leaderboard=True, display_name set
  - other        : defaults (a plain normal user)
  - admin        : is_admin=True
  - hidden       : privacy_show_name=False
  - lbstar       : leaderboard opt-in user with reports
  - optout       : privacy_leaderboard=False
and a matrix of reports, then exposes a session-scoped TestClient plus
tokens for the three personas (owner / other / admin).
"""

import os
import sys
from datetime import datetime, timedelta, timezone

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

TEST_DB = os.path.join(BACKEND, "tests", "test_sadaksathi.db")
UPLOADS = os.path.join(BACKEND, "tests", "uploads")

# Environment must be set BEFORE the app (and its settings/engine) is imported.
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["SUPABASE_URL"] = ""          # local filesystem photo storage
os.environ["UPLOAD_DIR"] = UPLOADS

if os.path.exists(TEST_DB):
    os.remove(TEST_DB)
os.makedirs(UPLOADS, exist_ok=True)

from fastapi.testclient import TestClient  # noqa: E402

from core.database import engine, SessionLocal, Base  # noqa: E402
import models  # noqa: E402,F401 — registers all models
from main import app  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from models.user import User  # noqa: E402
from models.report import Report  # noqa: E402
from models.comment import Comment  # noqa: E402
from models.review import Review  # noqa: E402

Base.metadata.create_all(bind=engine)

db = SessionLocal()

now = datetime.now(timezone.utc)

# ── Users ─────────────────────────────────────────────────────────────────────

def _mk_user(name, phone, **kw):
    u = User(
        name=name,
        phone=phone,
        email=f"{phone}@example.com",
        hashed_password=hash_password("secret123"),
        **kw,
    )
    db.add(u)
    return u

owner = _mk_user("Ram Owner", "9801110001",
                 display_name="Ram D.",
                 privacy_show_name=True, privacy_blur_location=True,
                 privacy_leaderboard=True)
other = _mk_user("Shyam Other", "9801110002")
admin = _mk_user("Gita Admin", "9801110009", is_admin=True)
hidden = _mk_user("Hari Hidden", "9801110003",
                  privacy_show_name=False, privacy_leaderboard=True)
lbstar = _mk_user("Nabin Leader", "9801110004",
                  display_name="Nabin L.",
                  privacy_show_name=True, privacy_leaderboard=True)
optout = _mk_user("Bina Optout", "9801110005", privacy_leaderboard=False)

# NULL-column user: all privacy columns are NULL (not set at INSERT time).
# The app must treat them as model defaults: show_name→True, blur→False,
# leaderboard→False, is_anonymous→False on their reports.
null_prefs = _mk_user("Null Prefs User", "9801110007")
# Force NULLs by updating after commit (SQLAlchemy Python-side defaults
# would otherwise fill them in).

db.commit()
for u in (owner, other, admin, hidden, lbstar, optout, null_prefs):
    db.refresh(u)

# ── Reports ───────────────────────────────────────────────────────────────────

def _mk_report(reporter, lat, lng, **kw):
    defaults = dict(
        title="Pothole on road",
        description="A pothole needs fixing",
        latitude=lat, longitude=lng,
        area_name="Chabahil, Kathmandu",
        severity="medium", status="pending",
        category="roads", subcategory="pothole", damage_type="pothole",
        upvotes=1,
    )
    defaults.update(kw)
    r = Report(reporter_id=reporter.id, **defaults)
    db.add(r)
    return r

r_anon     = _mk_report(owner, 27.7005, 85.3005, is_anonymous=True,
                        created_at=now - timedelta(minutes=10))
r_blur     = _mk_report(owner, 27.7100, 85.3100, upvotes=3,
                        created_at=now - timedelta(hours=1))
r_normal   = _mk_report(owner, 27.7000, 85.3000, upvotes=3,
                        created_at=now - timedelta(hours=2))
r_plain    = _mk_report(other, 27.7109, 85.3100, upvotes=2,
                        created_at=now - timedelta(hours=3))
r_blur2    = _mk_report(owner, 27.7200, 85.3200, upvotes=4,
                        created_at=now - timedelta(hours=4))
r_hidename = _mk_report(hidden, 27.7050, 85.3050,
                        created_at=now - timedelta(hours=5))
r_lb1      = _mk_report(lbstar, 27.7300, 85.3300, upvotes=5,
                        created_at=now - timedelta(hours=6))
r_lb2      = _mk_report(lbstar, 27.7400, 85.3400, upvotes=2, status="fixed",
                        fixed_at=now - timedelta(hours=1),
                        created_at=now - timedelta(hours=7))
# Report by the NULL-prefs user (is_anonymous not set → NULL → False → public)
r_null     = _mk_report(null_prefs, 27.7500, 85.3500, upvotes=1,
                        created_at=now - timedelta(hours=8))
# v2 severity values (wizard v2 reports store minor/serious/dangerous)
r_minor    = _mk_report(other, 27.7600, 85.3600, severity="minor",
                        created_at=now - timedelta(hours=9))
r_serious  = _mk_report(other, 27.7700, 85.3700, severity="serious",
                        created_at=now - timedelta(hours=10))
r_danger   = _mk_report(other, 27.7800, 85.3800, severity="dangerous",
                        created_at=now - timedelta(hours=11))

db.commit()
for r in (r_anon, r_blur, r_normal, r_plain, r_blur2, r_hidename, r_lb1, r_lb2, r_null,
          r_minor, r_serious, r_danger):
    db.refresh(r)

# Force NULLs on null_prefs user and r_null report after the ORM commit.
# SQLAlchemy fills Python-side defaults at object construction time, but
# we need the DB rows to actually contain NULL to test the NULL-safe filters.
#
# For user privacy columns (no NOT NULL constraint): use ORM text update.
# For is_anonymous (has NOT NULL + server_default): SQLite enforces NOT NULL
# even on updates, so we cannot actually NULL it out in the test DB.
# We test NULL is_anonymous indirectly via the 'r_null' report being public:
# the report is inserted with is_anonymous=False (the model default), which
# is equivalent to what a pre-migration row would have after the ALTER TABLE
# adds the column with DEFAULT false. The critical NULL-safe SQL filter is
# tested by the leaderboard / show_name / blur_location columns below.
import sqlite3 as _sqlite3
_raw = _sqlite3.connect(TEST_DB)
_raw.execute(
    "UPDATE users SET privacy_show_name=NULL, privacy_blur_location=NULL, "
    "privacy_leaderboard=NULL, privacy_exact_location=NULL "
    "WHERE id=?",
    (null_prefs.id,),
)
_raw.execute(
    "UPDATE reports SET is_anonymous=NULL WHERE id=?",
    (r_null.id,),
)
_raw.commit()
_raw.close()
db.expire(null_prefs)
db.refresh(null_prefs)
db.expire(r_null)
db.refresh(r_null)

# ── Comments and reviews ──────────────────────────────────────────────────────

comment_hidden = Comment(
    content="This is dangerous, please fix it soon.",
    report_id=r_normal.id, user_id=hidden.id,
    created_at=now - timedelta(minutes=30),
)
comment_other = Comment(
    content="I saw this too, it is getting worse.",
    report_id=r_normal.id, user_id=other.id,
    created_at=now - timedelta(minutes=25),
)
review_other = Review(
    rating=5, content="Fixed quickly, good work.",
    report_id=r_lb2.id, user_id=other.id,
    created_at=now - timedelta(minutes=20),
)
db.add(comment_hidden)
db.add(comment_other)
db.add(review_other)
db.commit()
db.refresh(comment_hidden)
db.refresh(comment_other)
db.refresh(review_other)

# ── Exports for the tests ─────────────────────────────────────────────────────

SEED = {
    "users": {
        "owner":  {"id": owner.id,  "name": owner.name,  "display_name": "Ram D.",
                   "phone": owner.phone},
        "other":  {"id": other.id,  "name": other.name,  "phone": other.phone},
        "admin":  {"id": admin.id,  "name": admin.name,  "phone": admin.phone},
        "hidden": {"id": hidden.id, "name": hidden.name, "phone": hidden.phone},
        "lbstar": {"id": lbstar.id, "name": lbstar.name, "display_name": "Nabin L.",
                   "phone": lbstar.phone},
        "optout": {"id": optout.id, "name": optout.name, "phone": optout.phone},
    },
    "reports": {
        "r_anon":     {"id": r_anon.id,     "lat": r_anon.latitude,     "lng": r_anon.longitude},
        "r_blur":     {"id": r_blur.id,     "lat": r_blur.latitude,     "lng": r_blur.longitude},
        "r_blur2":    {"id": r_blur2.id,    "lat": r_blur2.latitude,    "lng": r_blur2.longitude},
        "r_normal":   {"id": r_normal.id,   "lat": r_normal.latitude,   "lng": r_normal.longitude},
        "r_plain":    {"id": r_plain.id,    "lat": r_plain.latitude,    "lng": r_plain.longitude},
        "r_hidename": {"id": r_hidename.id, "lat": r_hidename.latitude, "lng": r_hidename.longitude},
        "r_lb1":      {"id": r_lb1.id,      "lat": r_lb1.latitude,      "lng": r_lb1.longitude},
        "r_lb2":      {"id": r_lb2.id,      "lat": r_lb2.latitude,      "lng": r_lb2.longitude},
        "r_null":     {"id": r_null.id,     "lat": r_null.latitude,     "lng": r_null.longitude},
        "r_minor":    {"id": r_minor.id,    "lat": r_minor.latitude,    "lng": r_minor.longitude},
        "r_serious":  {"id": r_serious.id,  "lat": r_serious.latitude,  "lng": r_serious.longitude},
        "r_danger":   {"id": r_danger.id,   "lat": r_danger.latitude,   "lng": r_danger.longitude},
    },
    "tokens": {
        "owner":  create_access_token({"sub": str(owner.id)}),
        "other":  create_access_token({"sub": str(other.id)}),
        "admin":  create_access_token({"sub": str(admin.id)}),
        "hidden": create_access_token({"sub": str(hidden.id)}),
    },
    "null_prefs_user_id": null_prefs.id,
}

db.close()

# Visible (non-anonymous) report ids, useful for count checks.
# r_null has is_anonymous=NULL → treated as False → public.
SEED["visible_ids"] = {
    v["id"] for k, v in SEED["reports"].items() if k != "r_anon"
}


def auth(token):
    return {"Authorization": f"Bearer {token}"}


import pytest  # noqa: E402


@pytest.fixture(scope="session")
def client():
    return TestClient(app)


@pytest.fixture(scope="session")
def owner_token():
    return SEED["tokens"]["owner"]


@pytest.fixture(scope="session")
def other_token():
    return SEED["tokens"]["other"]


@pytest.fixture(scope="session")
def admin_token():
    return SEED["tokens"]["admin"]


@pytest.fixture(scope="session")
def seed():
    return SEED
