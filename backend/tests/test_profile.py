"""
Tests for GET /users/profile changes:
  - rank is null when the user has opted out of the leaderboard
  - a user only gets their own reports
  - each report includes category, area_name, area_name_ne, is_anonymous
"""

import pytest
from tests.conftest import SEED, auth
from core.security import create_access_token


def test_rank_null_when_opted_out(client):
    """optout user has privacy_leaderboard=False → rank must be null."""
    optout_token = create_access_token({"sub": str(SEED["users"]["optout"]["id"])})
    resp = client.get("/api/users/profile", headers=auth(optout_token))
    assert resp.status_code == 200
    data = resp.json()
    assert data["rank"] is None, f"Expected rank=null for opted-out user, got {data['rank']}"


def test_profile_returns_only_own_reports(client, other_token):
    """other user's profile must not contain any report belonging to owner."""
    owner_report_ids = {v["id"] for v in SEED["reports"].values()
                        if v["id"] in {
                            SEED["reports"]["r_anon"]["id"],
                            SEED["reports"]["r_blur"]["id"],
                            SEED["reports"]["r_normal"]["id"],
                            SEED["reports"]["r_blur2"]["id"],
                        }}
    resp = client.get("/api/users/profile", headers=auth(other_token))
    assert resp.status_code == 200
    data = resp.json()
    returned_ids = {r["id"] for r in data["reports"]}
    overlap = returned_ids & owner_report_ids
    assert not overlap, (
        f"other user's profile contains owner's report ids: {overlap}"
    )


def test_profile_reports_include_owner_fields(client, owner_token):
    """Every report in the profile response must include category, area_name,
    area_name_ne, and is_anonymous fields."""
    resp = client.get("/api/users/profile", headers=auth(owner_token))
    assert resp.status_code == 200
    data = resp.json()
    reports = data["reports"]
    assert len(reports) > 0, "Expected at least one report for owner"
    for report in reports:
        assert "category" in report, f"Missing 'category' in report {report['id']}"
        assert "area_name" in report, f"Missing 'area_name' in report {report['id']}"
        assert "area_name_ne" in report, f"Missing 'area_name_ne' in report {report['id']}"
        assert "is_anonymous" in report, f"Missing 'is_anonymous' in report {report['id']}"
