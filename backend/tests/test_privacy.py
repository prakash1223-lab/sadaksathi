"""
Privacy-enforcement test suite.

Three personas throughout:
  - owner : the report's owner (sees exact data)
  - other : another normal user (sees public/privacy-filtered data)
  - admin : an administrator (sees exact data)

Covers AC-1 .. AC-10 from the implementation plan plus three pure-unit
tests of core/privacy.py.
"""

import io
import json
import math
import os
import struct
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.privacy import (  # noqa: E402
    author_label,
    blurred_coords,
    blur_offset_m,
)
from models.user import User  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def haversine(lat1, lon1, lat2, lon2):
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def all_public_report_ids(client):
    resp = client.get("/api/reports?limit=100")
    assert resp.status_code == 200
    return [r["id"] for r in resp.json()]


def get_report(client, rid, headers=None):
    return client.get(f"/api/reports/{rid}", headers=headers)


# ── AC-1: anonymous reports hidden from every public endpoint ─────────────────

def test_anon_hidden_everywhere(client, other_token):
    anon_id = SEED["reports"]["r_anon"]["id"]

    # Public list
    ids = all_public_report_ids(client)
    assert anon_id not in ids

    # Heatmap: exactly the visible reports, and the anonymous report's
    # exact position is not among the points
    heat = client.get("/api/reports/heatmap")
    assert heat.status_code == 200
    points = heat.json()
    assert len(points) == len(SEED["visible_ids"])

    # Nearby (duplicate check) — authenticated normal user near the spot
    a_lat = SEED["reports"]["r_anon"]["lat"]
    a_lng = SEED["reports"]["r_anon"]["lng"]
    nearby = client.get(
        "/api/reports/nearby",
        params={"lat": a_lat, "lng": a_lng, "category": "roads", "radius": 1000},
        headers=auth(other_token),
    )
    assert nearby.status_code == 200
    assert anon_id not in [r["id"] for r in nearby.json()]

    # Public stats total matches visible data only
    stats = client.get("/api/stats/home")
    assert stats.status_code == 200
    visible = [i for i in SEED["visible_ids"]]
    assert stats.json()["total_reports"] == len(visible)
    assert stats.json()["total_reports"] == len(all_public_report_ids(client))

    # Root stats endpoint
    root = client.get("/api/stats")
    assert root.status_code == 200
    assert root.json()["total_reports"] == len(visible)

    # Owner sees own anonymous report in profile
    prof = client.get("/api/users/profile", headers=auth(SEED["tokens"]["owner"]))
    assert prof.status_code == 200
    assert anon_id in [r["id"] for r in prof.json()["reports"]]

    # Admin sees it in the admin view
    admin_reports = client.get(
        "/api/admin/reports?limit=100", headers=auth(SEED["tokens"]["admin"])
    )
    assert admin_reports.status_code == 200
    assert anon_id in [r["id"] for r in admin_reports.json()]


# ── AC-2: anonymous detail 404 for the public ─────────────────────────────────

def test_anon_detail_404(client, owner_token, other_token, admin_token):
    anon_id = SEED["reports"]["r_anon"]["id"]

    # Unauthenticated
    assert get_report(client, anon_id).status_code == 404
    # Another normal user
    assert get_report(client, anon_id, auth(other_token)).status_code == 404
    # Comments and reviews are gated the same way
    assert client.get(f"/api/reports/{anon_id}/comments").status_code == 404
    assert client.get(f"/api/reports/{anon_id}/reviews").status_code == 404

    # Owner sees it
    r = get_report(client, anon_id, auth(owner_token))
    assert r.status_code == 200
    assert r.json()["reporter"]["id"] == SEED["users"]["owner"]["id"]

    # Admin sees it
    r = get_report(client, anon_id, auth(admin_token))
    assert r.status_code == 200
    assert r.json()["reporter"]["id"] == SEED["users"]["owner"]["id"]


# ── AC-3: public counts match visible data ────────────────────────────────────

def test_counts_consistent(client):
    reports = client.get("/api/reports?limit=100").json()
    stats = client.get("/api/stats/home").json()
    assert len(reports) == stats["total_reports"]

    # Every returned report is visible (non-anonymous); r_null (NULL is_anonymous) is also visible
    assert set(r["id"] for r in reports) <= SEED["visible_ids"]
    # r_null must be present (NULL is_anonymous → public)
    assert SEED["reports"]["r_null"]["id"] in {r["id"] for r in reports}


# ── AC-4: show-name rule ──────────────────────────────────────────────────────

def test_name_rule(client, owner_token, other_token, admin_token):
    normal_id = SEED["reports"]["r_normal"]["id"]
    hidename_id = SEED["reports"]["r_hidename"]["id"]

    # Report whose owner has privacy_show_name=True and a display_name:
    # public sees the display_name, never the real name.
    r = get_report(client, normal_id).json()
    assert r["reporter"]["name"] == "Ram D."
    assert r["reporter"]["name"] != SEED["users"]["owner"]["name"]

    # Same in the public list
    listing = {x["id"]: x for x in client.get("/api/reports?limit=100").json()}
    assert listing[normal_id]["reporter"]["name"] == "Ram D."

    # Report whose owner has privacy_show_name=False: "A citizen"
    r = get_report(client, hidename_id).json()
    assert r["reporter"]["name"] == "A citizen"
    assert listing[hidename_id]["reporter"]["name"] == "A citizen"

    # The owner token (not the report owner here) still sees "A citizen"
    r = get_report(client, hidename_id, auth(owner_token)).json()
    assert r["reporter"]["name"] == "A citizen"

    # Admin sees the real name
    r = get_report(client, hidename_id, auth(admin_token)).json()
    assert r["reporter"]["name"] == SEED["users"]["hidden"]["name"]

    # Comments: the hidden-name commenter shows as "A citizen" to the
    # public. The report owner (a different person) also sees "A citizen" —
    # name privacy belongs to the commenter, not to the report owner.
    # Only the commenter themselves and admins see the real name.
    comments = client.get(f"/api/reports/{normal_id}/comments")
    assert comments.status_code == 200
    names = [c["user"]["name"] for c in comments.json()]
    # Two comments: hidden-name user and other (show_name default=True).
    assert "A citizen" in names                                    # hidden commenter masked
    assert SEED["users"]["other"]["name"] in names                 # other's name visible

    # Report owner sees hidden commenter as "A citizen" too (issue-2 fix)
    comments = client.get(
        f"/api/reports/{normal_id}/comments", headers=auth(owner_token)
    )
    names = [c["user"]["name"] for c in comments.json()]
    assert "A citizen" in names                                    # hidden still masked
    assert SEED["users"]["other"]["name"] in names

    # Hidden commenter viewing their own comment sees their real name (self-view)
    comments = client.get(
        f"/api/reports/{normal_id}/comments",
        headers=auth(SEED["tokens"]["hidden"]),
    )
    name_map = {c["is_mine"]: c["user"]["name"] for c in comments.json() if c["is_mine"]}
    assert name_map[True] == SEED["users"]["hidden"]["name"]

    # Admin sees all real names
    comments = client.get(
        f"/api/reports/{normal_id}/comments", headers=auth(admin_token)
    )
    names = [c["user"]["name"] for c in comments.json()]
    assert SEED["users"]["hidden"]["name"] in names

    # Reviews: reviewer "other" (show_name=True) is shown by real name
    lb2_id = SEED["reports"]["r_lb2"]["id"]
    reviews = client.get(f"/api/reports/{lb2_id}/reviews")
    assert reviews.status_code == 200
    rv = reviews.json()["reviews"][0]
    assert rv["user"]["name"] == SEED["users"]["other"]["name"]


# ── AC-5: no phone / email / user id anywhere in public responses ─────────────

def _walk(node):
    if isinstance(node, dict):
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)
    else:
        yield node


def test_no_pii(client):
    phone_numbers = [
        SEED["users"][k]["phone"] for k in SEED["users"]
    ]
    emails = [f"{p}@example.com" for p in phone_numbers]

    urls = [
        "/api/reports?limit=100",
        f"/api/reports/{SEED['reports']['r_normal']['id']}",
        f"/api/reports/{SEED['reports']['r_normal']['id']}/comments",
        f"/api/reports/{SEED['reports']['r_lb2']['id']}/reviews",
        "/api/users/leaderboard",
        "/api/stats/home",
        "/api/reports/heatmap",
    ]
    for url in urls:
        body = client.get(url).json()
        text = json.dumps(body)
        for phone in phone_numbers:
            assert phone not in text, f"phone leaked via {url}"
        for email in emails:
            assert email not in text, f"email leaked via {url}"

    # No reporter ids or user ids in report responses
    for url in ["/api/reports?limit=100",
                f"/api/reports/{SEED['reports']['r_normal']['id']}"]:
        body = client.get(url).json()
        reports = body if isinstance(body, list) else [body]
        for r in reports:
            assert r["reporter"]["id"] == 0
            assert r["reporter"]["phone"] == ""
            assert r["reporter_id"] == 0
            assert "email" not in json.dumps(r).lower()

    # Leaderboard exposes no user ids
    lb = client.get("/api/users/leaderboard").json()
    for entry in lb:
        assert entry["user_id"] == 0


# ── AC-6: deterministic blur, owner/admin exact ────────────────────────────────

def test_blur_deterministic(client, owner_token, admin_token):
    rid = SEED["reports"]["r_blur"]["id"]
    exact = (SEED["reports"]["r_blur"]["lat"], SEED["reports"]["r_blur"]["lng"])

    r1 = get_report(client, rid).json()
    r2 = get_report(client, rid).json()
    assert (r1["latitude"], r1["longitude"]) == (r2["latitude"], r2["longitude"])
    assert (r1["latitude"], r1["longitude"]) != exact  # actually blurred

    d = haversine(exact[0], exact[1], r1["latitude"], r1["longitude"])
    assert 200 <= d <= 505  # radius in [250, 500)

    # Owner and admin see exact coordinates
    ro = get_report(client, rid, auth(owner_token)).json()
    assert (ro["latitude"], ro["longitude"]) == exact
    ra = get_report(client, rid, auth(admin_token)).json()
    assert (ra["latitude"], ra["longitude"]) == exact


# ── AC-7: blurred coords in heatmap, nearby, stats snippets ────────────────────

def test_blur_coverage(client, other_token):
    blur_id = SEED["reports"]["r_blur"]["id"]
    exact = (SEED["reports"]["r_blur"]["lat"], SEED["reports"]["r_blur"]["lng"])

    class _R:  # minimal report stand-in for blurred_coords
        id = blur_id
        latitude, longitude = exact

    expected = blurred_coords(_R)

    # Heatmap contains the blurred position
    heat = client.get("/api/reports/heatmap").json()
    assert any(
        haversine(expected[0], expected[1], p["lat"], p["lng"]) < 1 for p in heat
    )
    # The exact position itself is never a heatmap point
    assert all(
        haversine(exact[0], exact[1], p["lat"], p["lng"]) > 1 for p in heat
    )

    # Nearby: query from the blurred position, the report is ~0 m away
    nearby = client.get(
        "/api/reports/nearby",
        params={
            "lat": expected[0], "lng": expected[1],
            "category": "roads", "radius": 50,
        },
        headers=auth(other_token),
    )
    assert nearby.status_code == 200
    assert blur_id in [n["id"] for n in nearby.json()]

    # Stats: latest_report (r_blur is the newest visible report) shows the
    # blurred coordinates
    stats = client.get("/api/stats/home").json()
    latest = stats["latest_report"]
    assert latest["id"] == blur_id
    assert haversine(expected[0], expected[1], latest["latitude"], latest["longitude"]) < 1


# ── AC-8: nearby distances are measured from the displayed position ───────────

def test_nearby_distance_not_exact(client, other_token):
    blur = SEED["reports"]["r_blur"]
    plain = SEED["reports"]["r_plain"]

    class _R:
        id = blur["id"]
        latitude, longitude = blur["lat"], blur["lng"]

    expected = blurred_coords(_R)
    blur_disp_dist = haversine(blur["lat"], blur["lng"], expected[0], expected[1])

    # Query from the blurred report's EXACT position. The unblurred report
    # ~100 m away must be first; the blurred one must appear at roughly the
    # blur radius, not at ~0 m.
    resp = client.get(
        "/api/reports/nearby",
        params={
            "lat": blur["lat"], "lng": blur["lng"],
            "category": "roads", "radius": 800,
        },
        headers=auth(other_token),
    )
    assert resp.status_code == 200
    results = resp.json()
    ids = [r["id"] for r in results]
    assert plain["id"] in ids and blur["id"] in ids

    by_id = {r["id"]: r for r in results}
    # Plain report: exact distance ~100 m
    d_plain = haversine(blur["lat"], blur["lng"], plain["lat"], plain["lng"])
    assert abs(by_id[plain["id"]]["distance_m"] - d_plain) < 5

    # Blurred report: distance measured from the displayed position
    assert abs(by_id[blur["id"]]["distance_m"] - blur_disp_dist) < 5
    assert 200 <= by_id[blur["id"]]["distance_m"] <= 520

    # Sort order follows the returned (displayed) distance
    dists = [r["distance_m"] for r in results]
    assert dists == sorted(dists)
    assert by_id[plain["id"]]["distance_m"] < by_id[blur["id"]]["distance_m"]


# ── AC-9: leaderboard opt-in + name rule + no ids ─────────────────────────────

def test_leaderboard(client):
    lb = client.get("/api/users/leaderboard")
    assert lb.status_code == 200
    entries = lb.json()

    names = [e["name"] for e in entries]
    # Opt-out user absent
    assert SEED["users"]["optout"]["name"] not in names
    # Hidden-name user absent
    assert SEED["users"]["hidden"]["name"] not in names
    # Eligible user present with their display name
    assert "Nabin L." in names
    # No real user ids
    assert all(e["user_id"] == 0 for e in entries)

    # Anonymous reports do not score: owner's score comes from the 3
    # non-anonymous reports only.
    owner_entry = next(e for e in entries if e["name"] == "Ram D.")
    assert owner_entry["total_reports"] == 3


# ── AC-10: EXIF / GPS stripping on the photo path ─────────────────────────────

def _gps_jpeg_bytes():
    """Build a JPEG carrying a GPS EXIF block (no piexif available)."""
    from PIL import Image

    img = Image.new("RGB", (64, 64), (200, 30, 30))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    jpeg = buf.getvalue()

    # Minimal little-endian TIFF: IFD0 with one entry (GPSInfo pointer
    # 0x8825) -> GPS IFD with one entry (GPSLatitude, 3 RATIONALs).
    ifd0 = struct.pack("<H", 1) + struct.pack("<HHI", 0x8825, 4, 1) + struct.pack("<I", 26)
    gps_ifd = struct.pack("<H", 1) + struct.pack("<HHI", 2, 5, 3) + struct.pack("<I", 44) + struct.pack("<i", 0)
    rationals = b"".join(struct.pack("<II", v, 1) for v in (27, 42, 0))  # 27° 42' 0"
    tiff = b"II" + struct.pack("<HI", 42, 8) + ifd0 + gps_ifd + rationals

    app1 = b"\xff\xe1" + struct.pack(">H", 2 + 6 + len(tiff)) + b"Exif\x00\x00" + tiff
    return jpeg[:2] + app1 + jpeg[2:]


def test_exif_stripped(client, owner_token):
    raw = _gps_jpeg_bytes()

    # Sanity: the crafted file does carry a GPS pointer
    from PIL import Image
    check = Image.open(io.BytesIO(raw))
    exif = check._getexif() or {}
    assert 34853 in exif  # GPSInfo IFD pointer present

    resp = client.post(
        "/api/reports/v2",
        data={
            "category": "roads",
            "subcategory": "pothole",
            "severity": "minor",
            "description": "Pothole near school",
            "lat": "27.7150",
            "lng": "85.3150",
            "area_name": "Baneshwor, Kathmandu",
            "is_anonymous": "false",
        },
        files={"photo": ("gps.jpg", raw, "image/jpeg")},
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    photo_url = resp.json()["photo_url"]
    assert photo_url  # local /uploads path

    # Fetch what the server actually stored
    stored = client.get(photo_url)
    assert stored.status_code == 200
    stored_img = Image.open(io.BytesIO(stored.content))
    exif = stored_img._getexif()
    assert not exif or 34853 not in exif  # no GPS block
    assert b"Exif" not in stored.content[:200]


# ── Issue-1 fix: bbox filter uses displayed (blurred) coords, not exact ───────

def test_bbox_does_not_reveal_exact_position(client):
    """The bbox membership answer must not reveal the exact position of a blurred report.

    After the fix the SQL fetches a padded superset and Python filters on the
    displayed (blurred) coordinates. So:
    - A tiny box around the EXACT stored position must NOT return the blurred
      report (the exact position is hidden from the public).
    - A tiny box around the DISPLAYED blurred position MUST return it.
    """
    blur = SEED["reports"]["r_blur"]

    class _R:
        id = blur["id"]
        latitude, longitude = blur["lat"], blur["lng"]

    disp_lat, disp_lng = blurred_coords(_R)
    exact_lat, exact_lng = blur["lat"], blur["lng"]
    pad = 0.0001  # ~11 m — tight enough to distinguish exact vs blurred

    # Tight box around the exact stored position → report must NOT appear
    r = client.get(
        "/api/reports",
        params={
            "min_lat": exact_lat - pad, "max_lat": exact_lat + pad,
            "min_lng": exact_lng - pad, "max_lng": exact_lng + pad,
            "limit": 100,
        },
    )
    assert r.status_code == 200
    ids = [rep["id"] for rep in r.json()]
    assert blur["id"] not in ids, (
        "Blurred report appeared in a box around its exact stored position — "
        "bbox oracle not fixed"
    )

    # Tight box around the displayed blurred position → report MUST appear
    r = client.get(
        "/api/reports",
        params={
            "min_lat": disp_lat - pad, "max_lat": disp_lat + pad,
            "min_lng": disp_lng - pad, "max_lng": disp_lng + pad,
            "limit": 100,
        },
    )
    assert r.status_code == 200
    ids = [rep["id"] for rep in r.json()]
    assert blur["id"] in ids, (
        "Blurred report absent from a box around its displayed position"
    )


# ── Issue-6 fix: nearby radius must be positive ───────────────────────────────

def test_nearby_radius_validation(client, other_token):
    """Zero and negative radii must be rejected with 422."""
    for bad_radius in (0, -1, -100):
        resp = client.get(
            "/api/reports/nearby",
            params={"lat": 27.71, "lng": 85.31, "category": "roads",
                    "radius": bad_radius},
            headers=auth(other_token),
        )
        assert resp.status_code == 422, (
            f"radius={bad_radius} should return 422, got {resp.status_code}"
        )


# ── Pure-unit tests ───────────────────────────────────────────────────────────

def test_blur_pure():
    a1, r1 = blur_offset_m(1)
    a2, r2 = blur_offset_m(1)
    assert (a1, r1) == (a2, r2)  # deterministic
    assert 250 <= r1 < 500
    assert 0 <= a1 < 2 * math.pi


def test_blur_distance_bound():
    class _R:
        latitude, longitude = 27.7, 85.3

        def __init__(self, rid):
            self.id = rid

    for rid in range(1, 1001):
        _R.latitude, _R.longitude = 27.7, 85.3
        r = _R(rid)
        lat, lng = blurred_coords(r)
        d = haversine(27.7, 85.3, lat, lng)
        assert d <= 505, f"report {rid} displaced {d} m"


def test_author_label_cases():
    u = User(
        name="Real Name",
        display_name="Display Name",
        phone="9801110001",
        hashed_password="x",
        privacy_show_name=True,
    )
    admin = User(name="A", phone="9801110002", hashed_password="x", is_admin=True)

    # Privileged (self) and admin see the display name
    assert author_label(u, u) == "Display Name"
    assert author_label(u, admin) == "Display Name"
    # Public sees the display name when show_name is on
    assert author_label(u, None) == "Display Name"
    # show_name off -> A citizen
    u.privacy_show_name = False
    assert author_label(u, None) == "A citizen"
    assert author_label(u, admin) == "Display Name"
    # Anonymous -> A citizen
    u.privacy_show_name = True
    assert author_label(u, None, is_anonymous=True) == "A citizen"
    # No display_name -> fall back to name
    u.display_name = None
    assert author_label(u, None) == "Real Name"
    # NULL privacy_show_name -> treated as True (show name)
    u.privacy_show_name = None
    assert author_label(u, None) == "Real Name"


# ── NULL-column tests ─────────────────────────────────────────────────────────
# These tests confirm that when privacy columns are NULL in the database they
# are treated as the model defaults, not as a restrictive value.

def test_null_is_anonymous_report_is_public(client):
    """A report with is_anonymous=NULL must appear on public endpoints (NULL → False).

    conftest forces is_anonymous to NULL on r_null via a raw sqlite3 UPDATE
    after the ORM commit (the model column is nullable=True; Postgres also
    has is_nullable=YES). This directly tests the OR IS NULL branch in
    exclude_anonymous() / sql_exclude_anonymous().
    """
    null_id = SEED["reports"]["r_null"]["id"]

    # Verify the NULL is actually in the DB (not silently defaulted to False)
    import sqlite3 as _s3, os as _os
    _db_path = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "test_sadaksathi.db")
    _conn = _s3.connect(_db_path)
    row = _conn.execute("SELECT is_anonymous FROM reports WHERE id=?", (null_id,)).fetchone()
    _conn.close()
    assert row[0] is None, f"Expected NULL in is_anonymous, got {row[0]!r}"

    # Public list must include the NULL-anonymous report
    ids = all_public_report_ids(client)
    assert null_id in ids, "NULL is_anonymous report missing from public list"

    # Public detail must succeed
    r = get_report(client, null_id)
    assert r.status_code == 200


def test_null_show_name_shows_name(client):
    """A user with privacy_show_name=NULL is treated as True — name shown publicly."""
    null_id = SEED["reports"]["r_null"]["id"]
    r = get_report(client, null_id).json()
    # null_prefs has no display_name; name falls back to user.name
    # and show_name=NULL→True so the name must NOT be "A citizen"
    assert r["reporter"]["name"] != "A citizen", (
        "privacy_show_name=NULL should show name, not hide it"
    )


def test_null_blur_location_no_blur(client):
    """A user with privacy_blur_location=NULL is treated as False — exact coords returned."""
    null_id = SEED["reports"]["r_null"]["id"]
    exact_lat = SEED["reports"]["r_null"]["lat"]
    exact_lng = SEED["reports"]["r_null"]["lng"]
    r = get_report(client, null_id).json()
    assert r["latitude"] == exact_lat
    assert r["longitude"] == exact_lng


def test_null_leaderboard_user_hidden(client):
    """A user with privacy_leaderboard=NULL must NOT appear on the leaderboard (NULL → False)."""
    # null_prefs has privacy_show_name=NULL (→True) and privacy_leaderboard=NULL (→False).
    # They have one visible report but should NOT appear because they never opted in.
    lb = client.get("/api/users/leaderboard").json()
    names = [e["name"] for e in lb]
    # Their display_name is None so the label would be their name ("Null Prefs User")
    assert "Null Prefs User" not in names, (
        "User with NULL leaderboard pref should be hidden (NULL → False, opt-in)"
    )


def test_default_leaderboard_opt_in(client):
    """A user created with no privacy_leaderboard value (model default=False) is hidden.

    Uses the TestClient to register a fresh user so privacy_leaderboard is
    never set, then checks both the leaderboard and GET /api/users/profile rank.
    """
    # Register a new user — privacy_leaderboard will use the model default (False).
    phone = "9801119999"
    resp = client.post("/api/auth/register", json={
        "name": "Default Prefs User",
        "phone": phone,
        "password": "secret123",
    })
    assert resp.status_code in (200, 201), resp.text
    token = resp.json().get("access_token")
    assert token, "Expected access_token in register response"

    # User must NOT appear on the leaderboard (opted out by default).
    lb = client.get("/api/users/leaderboard").json()
    names = [e["name"] for e in lb]
    assert "Default Prefs User" not in names, (
        "User with model-default privacy_leaderboard should not appear on leaderboard"
    )

    # GET /api/users/profile rank must be null (not eligible).
    prof = client.get("/api/users/profile", headers=auth(token))
    assert prof.status_code == 200
    assert prof.json()["rank"] is None, (
        "User with model-default privacy_leaderboard should have rank=null in profile"
    )


def test_null_prefs_no_pii(client):
    """Public responses for NULL-prefs reports must still not leak PII."""
    null_id = SEED["reports"]["r_null"]["id"]
    body = get_report(client, null_id).json()
    text = json.dumps(body)
    for key in SEED["users"]:
        phone = SEED["users"][key]["phone"]
        assert phone not in text, f"Phone leaked for null-prefs report: {phone}"
    assert body["reporter"]["id"] == 0
    assert body["reporter_id"] == 0