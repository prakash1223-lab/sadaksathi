"""
Tests for v2 severity values (minor/serious/dangerous) in the admin API.

The reports table stores severity as a plain string. Wizard v2 reports
store 'minor'/'serious'/'dangerous'; legacy reports store
'low'/'medium'/'high'. Any Pydantic response schema that types severity as
SeverityEnum fails validation (HTTP 500) whenever a v2 report is in the
result — which is why /admin showed "0 reports".
"""

import pytest
from tests.conftest import SEED, auth

V2_REPORTS = [
    ("r_minor",    "minor"),
    ("r_serious",  "serious"),
    ("r_danger",   "dangerous"),
]


def test_admin_reports_include_v2_severity(client, admin_token):
    """GET /api/admin/reports must return 200 and include v2-severity reports
    with their severity returned as the stored string."""
    resp = client.get("/api/admin/reports?limit=100", headers=auth(admin_token))
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text[:500]}"
    by_id = {r["id"]: r for r in resp.json()}
    for key, sev in V2_REPORTS:
        rid = SEED["reports"][key]["id"]
        assert rid in by_id, f"Report {key} (id={rid}) missing from admin reports"
        assert by_id[rid]["severity"] == sev, (
            f"Report {key} severity expected {sev!r}, got {by_id[rid]['severity']!r}"
        )


def test_admin_reports_severity_filter_v2(client, admin_token):
    """Filtering by a v2 severity must return the matching v2 report."""
    rid = SEED["reports"]["r_danger"]["id"]
    resp = client.get("/api/admin/reports?severity=dangerous&limit=100",
                      headers=auth(admin_token))
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text[:500]}"
    ids = {r["id"] for r in resp.json()}
    assert rid in ids, f"dangerous filter did not return r_danger (id={rid})"


def test_admin_status_update_on_v2_report(client, admin_token):
    """PATCH /api/admin/reports/{id}/status must succeed on a v2-severity report
    and return the report (with severity) without a validation error."""
    rid = SEED["reports"]["r_serious"]["id"]
    resp = client.patch(f"/api/admin/reports/{rid}/status",
                       headers=auth(admin_token),
                       data={"status": "in_progress"})
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text[:500]}"
    body = resp.json()
    assert body["id"] == rid
    assert body["status"] == "in_progress"
    assert body["severity"] == "serious"


def test_admin_export_csv_includes_v2_severity(client, admin_token):
    """CSV export must succeed and list v2 severity labels, not crash or
    emit legacy values for v2 rows."""
    resp = client.get("/api/admin/export", headers=auth(admin_token))
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text[:500]}"
    text = resp.text
    for sev in ("minor", "serious", "dangerous"):
        assert sev in text, f"CSV export missing severity {sev!r}"


def test_admin_stats_count_v2_severity(client, admin_token):
    """Admin stats must count v2-severity reports in the new-style counters."""
    resp = client.get("/api/admin/stats", headers=auth(admin_token))
    assert resp.status_code == 200
    stats = resp.json()
    assert stats["dangerous_severity"] >= 1
    assert stats["serious_severity"] >= 1
    assert stats["minor_severity"] >= 1
