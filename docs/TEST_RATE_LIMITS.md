# Testing Rate Limits Locally

After starting your backend with the updated uvicorn command (see RENDER_START_COMMAND.md), test each rate limit with these curl commands.

## Prerequisites

```bash
# Start backend with proxy-headers enabled:
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"

# In another terminal, set your API base:
export API="http://localhost:8000/api"
```

---

## 1. Register (3 per hour per IP)

```bash
# Should succeed 3 times, then fail with 429
for i in {1..4}; do
  curl -X POST "$API/auth/register" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"Test User $i\",\"phone\":\"98000000$i\",\"password\":\"test123\"}"
  echo ""
done
```

Expected: First 3 succeed (201), 4th returns 429.

---

## 2. Login (5 per minute per IP + 10 failed per hour per phone)

The login endpoint has TWO rate limits:
- **IP-based**: 5 attempts per minute per client IP
- **Phone-based brute-force protection**: 10 FAILED attempts per hour per phone number

### Test IP limit (5/minute)

```bash
# Should succeed 5 times, then fail with 429
for i in {1..6}; do
  curl -X POST "$API/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"phone":"9800000001","password":"test123"}'
  echo ""
done
```

Expected: First 5 succeed (200), 6th returns 429.

### Test phone-based brute-force limit (10 failed/hour)

```bash
# Try 11 failed login attempts with the SAME phone but WRONG password
for i in {1..11}; do
  curl -X POST "$API/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"phone":"9800000001","password":"WRONG_PASSWORD"}'
  echo ""
  sleep 0.5  # space them to avoid IP limit
done
```

Expected: First 10 fail with 401 "Invalid phone number or password", 11th returns 429 "Too many failed attempts for this account. Try again in 1 hour."

**Important**: Successful logins do NOT count toward the limit and clear the counter. If you log in successfully, the failed-attempt count for that phone resets to zero.

---

## 3. Create Report (3 per minute AND 15 per day per user)

First, log in and get a token:

```bash
# Login and extract token (requires jq)
TOKEN=$(curl -s -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"phone":"9800000001","password":"test123"}' | jq -r '.access_token')

echo "Token: $TOKEN"
```

Test 3/minute limit:

```bash
# Should succeed 3 times, then fail with 429
for i in {1..4}; do
  curl -X POST "$API/reports" \
    -H "Authorization: Bearer $TOKEN" \
    -F "title=Test Report $i" \
    -F "latitude=27.7172" \
    -F "longitude=85.3240" \
    -F "severity=medium"
  echo ""
  sleep 1  # space them out slightly
done
```

Expected: First 3 succeed (201), 4th returns 429.

---

## 4. Upvote (60 per minute per user)

This would take 61 requests to trigger. Here's a quick test:

```bash
# Create a report first
REPORT_ID=$(curl -s -X POST "$API/reports" \
  -H "Authorization: Bearer $TOKEN" \
  -F "title=Upvote Test Report" \
  -F "latitude=27.7172" \
  -F "longitude=85.3240" \
  -F "severity=low" | jq -r '.id')

echo "Report ID: $REPORT_ID"

# Try upvoting rapidly (will fail after 60 in 1 minute)
for i in {1..65}; do
  curl -s -X POST "$API/reports/$REPORT_ID/upvote" \
    -H "Authorization: Bearer $TOKEN"
done
```

Expected: First 60 succeed, then 429.

---

## 5. Comment / Review (20 per hour per user)

```bash
# Try posting 21 comments rapidly
for i in {1..21}; do
  curl -s -X POST "$API/reports/$REPORT_ID/comments" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"content\":\"Test comment $i\"}"
  echo ""
done
```

Expected: First 20 succeed (201), 21st returns 429.

---

## 6. Delete Account (3 per hour per user)

```bash
# Should succeed 3 times, then fail (you'll need 3 different accounts for this)
curl -X DELETE "$API/users/account" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"password":"test123"}'
```

---

## 7. GET Endpoints (120 per minute per IP)

```bash
# Should succeed 120 times, then fail with 429
for i in {1..125}; do
  curl -s "$API/reports" > /dev/null
done

# Check the last one separately
curl "$API/reports"
```

Expected: First 120 succeed (200), subsequent requests return 429.

---

## 8. Health Endpoint (NO LIMIT)

```bash
# Should always succeed
for i in {1..200}; do
  curl -s http://localhost:8000/health > /dev/null
done

curl http://localhost:8000/health
```

Expected: All succeed (200), no rate limit.

---

## Expected 429 Response

When a rate limit is hit, you'll see:

```json
{
  "detail": "Too many requests. Please try again in a few minutes."
}
```

The response will have:
- Status: 429 Too Many Requests
- Header: `Retry-After: 60` (or appropriate seconds)

---

## Frontend Testing

1. Start the frontend dev server
2. Try logging in 6 times rapidly
3. You should see a toast/alert with:
   ```
   Too many requests. Please wait a moment and try again.
   (धेरै अनुरोध भयो। केही बेर पर्खेर पुनः प्रयास गर्नुहोस्।)
   ```

---

## Notes

- **In-memory storage**: Rate limit counters reset when the backend restarts
- **User-keyed limits**: Track by USER ID from JWT, so each user has their own bucket
- **IP-keyed limits**: Track by client IP. With `--proxy-headers`, uvicorn rewrites `request.client.host` from `X-Forwarded-For`, which is harder to spoof than manually parsing the header.
- **Phone-based brute-force**: Tracks FAILED login attempts per phone number. Successful login clears the counter.
- **Multiple limits**: Create report has BOTH 3/minute AND 15/day — whichever hits first blocks the request
