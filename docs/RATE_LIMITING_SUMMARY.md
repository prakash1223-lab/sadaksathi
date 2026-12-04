# Rate Limiting Implementation Summary

## Changes Made

### Backend

#### 1. **core/limiter.py**

**Key function improvements:**
- `_ip_key()` now uses `get_remote_address(request)` directly instead of manually parsing `X-Forwarded-For`. With `uvicorn --proxy-headers`, uvicorn validates the upstream proxy IP and rewrites `request.client.host`, making it harder to spoof than reading the header manually.

**Login brute-force protection (new):**
- In-memory tracker: `Dict[phone, List[datetime]]` stores failed login timestamps
- **10 failed attempts per hour per phone number** — keyed by the phone in the request body
- Only FAILED attempts count; successful login clears the counter
- Returns 429 "Too many failed attempts for this account. Try again in 1 hour."

Three new functions:
- `check_login_attempts(phone)` — raises 429 if limit exceeded (call BEFORE auth)
- `record_failed_login(phone)` — adds timestamp on auth failure
- `clear_failed_logins(phone)` — resets counter on successful login

**Why this works:**
- IP-based rate limit (`5/minute`) stops mass scanning from one IP
- Phone-based limit (`10 failed/hour`) stops distributed brute-force (many IPs targeting one account)
- Successful login doesn't consume the limit, so legitimate users aren't penalized

---

#### 2. **routes/auth.py**

Updated `POST /login`:
```python
@router.post("/login", response_model=TokenResponse)
@ip_limiter.limit("5/minute")
def login(request: Request, req: LoginRequest, db: Session = Depends(get_db)):
    # 1. Check phone-based brute-force limit BEFORE authenticating
    check_login_attempts(req.phone)
    
    # 2. Authenticate
    user = db.query(User).filter(User.phone == req.phone).first()
    if not user or not verify_password(req.password, user.hashed_password):
        # Record failed attempt
        record_failed_login(req.phone)
        raise HTTPException(401, detail="Invalid phone number or password")
    
    # 3. Success — clear any failed-login records
    clear_failed_logins(req.phone)
    
    token = create_access_token({"sub": str(user.id)})
    return {"access_token": token, "user": UserOut.from_user(user)}
```

---

### Frontend

#### 3. **utils/toast.js** (new file)

Global toast dispatcher:
```javascript
export function showGlobalToast(message, type = 'error') {
  window.dispatchEvent(
    new CustomEvent('global-toast', {
      detail: { message, type },
    })
  )
}
```

This bridges the gap between the axios interceptor (runs outside React) and React components.

---

#### 4. **App.jsx**

Added `GlobalToast` component:
- Listens for `window` `global-toast` events
- Displays toasts in the top-right corner (same visual style as Settings.jsx)
- Auto-dismisses after 5 seconds
- Multiple toasts stack vertically

Rendered at the root so it's always mounted regardless of route.

---

#### 5. **api/client.js**

Simplified 429 handling:
```javascript
import { showGlobalToast } from '../utils/toast'

const RATE_LIMIT_MSG =
  'Too many requests. Please wait a moment and try again.\n' +
  '(धेरै अनुरोध भयो। केही बेर पर्खेर पुनः प्रयास गर्नुहोस्।)'

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 429) {
      showGlobalToast(RATE_LIMIT_MSG, 'error')
    }
    return Promise.reject(error)
  }
)
```

Removed lazy toast library detection and `window.alert()` fallback — now uses the app's actual custom toast system directly.

---

#### 6. **index.css**

Added `@keyframes toastSlide` for the slide-in animation (used by both GlobalToast and Settings ToastList).

---

### Documentation

#### 7. **docs/TEST_RATE_LIMITS.md**

Moved from project root to `docs/` folder. Added section for testing the new phone-based brute-force limit:

```bash
# Try 11 failed login attempts with the SAME phone but WRONG password
for i in {1..11}; do
  curl -X POST "$API/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"phone":"9800000001","password":"WRONG_PASSWORD"}'
  echo ""
  sleep 0.5
done
```

Expected: 10 fail with 401, 11th returns 429 "Too many failed attempts for this account. Try again in 1 hour."

---

## Rate Limit Summary Table

| Endpoint                | Limit                        | Key           | Notes                                      |
|-------------------------|------------------------------|---------------|--------------------------------------------|
| POST /auth/login        | 5/minute                     | IP            | Stops mass scanning from one IP            |
| POST /auth/login        | 10 failed/hour               | Phone number  | Stops distributed brute-force              |
| POST /auth/register     | 3/hour                       | IP            | Prevents account spam                      |
| POST /reports           | 3/minute AND 15/day          | User ID       | Protects Gemini API quota                  |
| POST /reports/:id/upvote| 60/minute                    | User ID       | Prevents upvote spam                       |
| POST /reports/:id/comments | 20/hour                   | User ID       | Prevents comment spam                      |
| POST /reports/:id/reviews  | 20/hour                   | User ID       | Prevents review spam                       |
| DELETE /users/account   | 3/hour                       | User ID       | Prevents accidental rapid deletion         |
| GET /reports, etc.      | 120/minute                   | IP            | Blocks scraping scripts                    |
| GET /health             | Unlimited                    | —             | Health check must always respond           |

---

## Why `--proxy-headers` is Correct

Render (and most PaaS) runs your app behind a load-balancer that sets `X-Forwarded-For`. Without `--proxy-headers`, every request appears to come from the load-balancer's internal IP (e.g. `10.x.x.x`), so all users share one rate-limit bucket.

With `--proxy-headers --forwarded-allow-ips="*"`:
- Uvicorn reads `X-Forwarded-For` and rewrites `request.client.host` to the real client IP
- It validates the header came from a trusted upstream (the `--forwarded-allow-ips` list)
- `"*"` is correct for Render because their load-balancer IP can change

**Spoofing resistance**: A malicious client can send a fake `X-Forwarded-For` header, but Render's load-balancer will prepend the real client IP when forwarding the request to your app. With `--proxy-headers`, uvicorn takes the **first** IP from the resulting header (which is the client's real IP prepended by Render), not the one the client sent.

Example:
- Client sends: `X-Forwarded-For: 1.2.3.4` (fake)
- Render's LB prepends real IP: `X-Forwarded-For: 203.0.113.42, 1.2.3.4`
- Uvicorn with `--proxy-headers` uses `203.0.113.42` ✓

Without `--proxy-headers`, your code reading the header manually would see `203.0.113.42, 1.2.3.4` and have to decide which one is real. Using `get_remote_address()` after enabling `--proxy-headers` delegates that decision to uvicorn's trusted proxy logic.

---

## Testing

See `docs/TEST_RATE_LIMITS.md` for curl commands to test every limit.

Quick sanity check:
```bash
# Start backend
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"

# Try 11 failed logins
for i in {1..11}; do
  curl -s -X POST "http://localhost:8000/api/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"phone":"9800000001","password":"WRONG"}' | jq -r '.detail'
  sleep 0.5
done
```

Expected output:
- First 10: `Invalid phone number or password`
- 11th: `Too many failed attempts for this account. Try again in 1 hour.`

---

## Deployment Checklist

1. Update Render start command:
   ```
   uvicorn main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"
   ```

2. Redeploy backend (triggers `pip install slowapi==0.1.9`)

3. Deploy frontend (no new dependencies — just JS changes)

4. Test the phone-based brute-force limit in production with a throwaway account

---

## Security Notes

- **In-memory storage**: Rate limit counters reset on dyno restart. For a single Render instance this is acceptable. If you scale horizontally (multiple instances), you'll need a shared store (Redis).
  
- **Phone-based brute-force**: The `_failed_logins` dict grows unbounded. In production, consider a periodic cleanup task (e.g., every hour, remove entries where all timestamps are > 1 hour old).

- **Successful login clears the counter**: This prevents lockout for legitimate users who fat-finger their password a few times, then succeed.

- **429 responses are consistent**: Both IP-based and phone-based limits return the same `{"detail": "..."}` JSON format with a `Retry-After` header.
