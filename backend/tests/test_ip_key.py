"""
Tests for core/limiter._ip_key and the login rate-limit endpoint.

Coverage
--------
1. Valid cf-connecting-ip is returned even when request.client.host differs.
2. Two requests with the same cf-connecting-ip but different client.host
   produce the same key.
3. Missing cf-connecting-ip falls back to client.host.
4. Invalid (non-IP) cf-connecting-ip falls back to client.host.
5. IPv6 address in cf-connecting-ip is accepted.
6. Endpoint: POST /api/auth/login -- same cf-connecting-ip, different
   X-Forwarded-For each time, still gets 429 after 5 tries.
"""

import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient

from core.limiter import _ip_key


# -- Helper -------------------------------------------------------------------

def _make_request(cf_ip="", client_host="10.0.0.1", xff=""):
    """Build a minimal mock Request with the given header values."""
    headers = {}
    if cf_ip:
        headers["cf-connecting-ip"] = cf_ip
    if xff:
        headers["x-forwarded-for"] = xff

    req = MagicMock()
    req.headers = headers
    req.client = MagicMock()
    req.client.host = client_host
    return req


# -- Unit tests for _ip_key ---------------------------------------------------

def test_cf_ip_used_over_client_host():
    """Valid cf-connecting-ip is preferred even when client.host is different."""
    req = _make_request(cf_ip="1.2.3.4", client_host="10.0.0.99")
    assert _ip_key(req) == "1.2.3.4"


def test_same_cf_ip_different_client_host_same_key():
    """Two requests with the same cf-connecting-ip get the same rate-limit key."""
    req_a = _make_request(cf_ip="5.6.7.8", client_host="10.0.0.1")
    req_b = _make_request(cf_ip="5.6.7.8", client_host="192.168.1.50")
    assert _ip_key(req_a) == _ip_key(req_b)


def test_missing_cf_ip_falls_back_to_client_host():
    """When cf-connecting-ip is absent, client.host is returned."""
    req = _make_request(cf_ip="", client_host="10.0.0.5")
    assert _ip_key(req) == "10.0.0.5"


def test_invalid_cf_ip_falls_back_to_client_host():
    """A non-IP string in cf-connecting-ip is rejected; client.host is used."""
    req = _make_request(cf_ip="not-an-ip", client_host="10.0.0.6")
    assert _ip_key(req) == "10.0.0.6"


def test_ipv6_cf_ip_is_accepted():
    """A valid IPv6 address in cf-connecting-ip is returned as-is."""
    ipv6 = "2001:db8::1"
    req = _make_request(cf_ip=ipv6, client_host="10.0.0.7")
    assert _ip_key(req) == ipv6


# -- Endpoint test ------------------------------------------------------------

def _clear_limiter():
    """Wipe all in-memory rate-limit counters for the ip_limiter."""
    from core.limiter import ip_limiter
    # limits.storage.MemoryStorage keeps its counters in a Counter at .storage
    ip_limiter._storage.storage.clear()


@pytest.fixture()
def clean_client():
    """
    Fresh TestClient with the ip_limiter counters wiped before and after
    the test so counts never leak from (or into) other tests.
    """
    from main import app

    _clear_limiter()
    with TestClient(app) as c:
        yield c
    _clear_limiter()


def test_login_rate_limit_uses_cf_ip(clean_client):
    """
    Six login attempts from the SAME cf-connecting-ip, each with a different
    X-Forwarded-For value, must trigger a 429 on the sixth.

    The login endpoint allows 5/minute. Without the fix, varying XFF would
    make each request appear to come from a different IP, so no bucket would
    ever fill and the limit would never be enforced.
    """
    cf_ip = "203.0.113.42"
    payload = {"phone": "9800000001", "password": "wrongpassword"}

    responses = []
    for i in range(6):
        # Use a fresh spoofed XFF on every request
        resp = clean_client.post(
            "/api/auth/login",
            json=payload,
            headers={
                "cf-connecting-ip": cf_ip,
                "x-forwarded-for": f"192.0.2.{i + 1}",
            },
        )
        responses.append(resp.status_code)

    # Requests 1-5 are 401 (bad credentials); request 6 must be 429.
    assert responses[-1] == 429, (
        "Expected the 6th attempt from the same cf-connecting-ip to be 429; "
        f"got status codes: {responses}"
    )
