from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
import os

# Nepal timezone
os.environ.setdefault('TZ', 'Asia/Kathmandu')

from core.database import engine, Base
from core.config import settings
from core.limiter import ip_limiter, user_limiter
import models  # registers all models with Base


async def _rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Too many requests. Please try again in a few minutes."},
        headers={"Retry-After": str(exc.retry_after) if hasattr(exc, "retry_after") else "60"},
    )


app = FastAPI(
    title="SadakSathi API",
    description="Road Quality Reporting System for Nepal 🇳🇵",
    version="1.0.0",
)

# Register slowapi rate-limiter state and exception handler
app.state.limiter = ip_limiter  # required by slowapi
app.add_exception_handler(RateLimitExceeded, _rate_limit_handler)

# Build CORS origins: fixed entries + anything in ALLOWED_ORIGINS env var.
# FastAPI does NOT support wildcard origins with allow_credentials=True.
_ALWAYS_ALLOWED = [
    "http://localhost:5173",
    "http://localhost:5174",  # Vite fallback port when 5173 is in use
    "http://localhost:5175",  # one more fallback
    "https://sadaksathi-v1k9-three.vercel.app",
    "https://sadaksathi-zehj.vercel.app",
]
_extra = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
_origins = list(dict.fromkeys(_ALWAYS_ALLOWED + _extra))  # deduplicate, preserve order

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded photos as static files
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

from routes.auth import router as auth_router
from routes.reports import router as reports_router
from routes.users import router as users_router
from routes.ai import router as ai_router
from routes.admin import router as admin_router
from routes.notifications import router as notif_router
from routes.settings import router as settings_router
from routes.comments import router as comments_router
from routes.stats import router as stats_router
from routes.geo import router as geo_router

app.include_router(auth_router, prefix="/api")
app.include_router(reports_router, prefix="/api")
app.include_router(geo_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(ai_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(notif_router, prefix="/api")
app.include_router(settings_router, prefix="/api")
app.include_router(comments_router, prefix="/api")
app.include_router(stats_router, prefix="/api")


@app.on_event("startup")
async def startup():
    """Create DB tables and print startup info."""
    try:
        Base.metadata.create_all(bind=engine)

        # ── Safe column migrations ──────────────────────────────────────────
        # Add any columns that may not exist in older deployed DBs.
        from sqlalchemy import text
        from core.database import SessionLocal
        db = SessionLocal()
        try:
            migrations = [
                # Feature: before/after photo on fixed reports
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS after_photo_url TEXT",
                # Feature: reverse-geocoded short area name (English)
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS area_name VARCHAR(255)",
                # Feature: reverse-geocoded short area name (Nepali)
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS area_name_ne VARCHAR(255)",
                # Feature: wizard v2 — anonymous reports, extra photos, AI suggestion tracking
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS landmark VARCHAR(120)",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS extra_photo_urls TEXT",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_category VARCHAR(50)",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_subcategory VARCHAR(50)",
                # Feature: wizard v2 — category taxonomy columns
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS category VARCHAR(50)",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS subcategory VARCHAR(50)",
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS affected VARCHAR(255)",
            ]
            for sql in migrations:
                try:
                    db.execute(text(sql))
                    db.commit()
                except Exception as col_err:
                    db.rollback()
                    print(f"   Migration skipped (already applied or not needed): {col_err}")
        finally:
            db.close()
        # ────────────────────────────────────────────────────────────────────

        print("=" * 50)
        print("🛣️  SadakSathi API started!")
        db_display = settings.DATABASE_URL[:30] + "..." if len(settings.DATABASE_URL) > 30 else settings.DATABASE_URL
        print(f"   Database: {db_display}")
        print(f"   Upload dir: {settings.UPLOAD_DIR}")
        print("   Database tables: OK")
        print("=" * 50)
    except Exception as e:
        print(f"❌ STARTUP ERROR: {e}")
        import traceback
        traceback.print_exc()
        raise


@app.get("/", tags=["root"])
def root():
    return {
        "app": "SadakSathi API",
        "version": "1.0.0",
        "message": "Road Quality Reporting System for Nepal 🇳🇵",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.post("/api/setup-admin", tags=["setup"])
def setup_admin(secret: str = "sadaksathi-setup-2024"):
    """One-time endpoint to promote first user to admin. Remove after use."""
    if secret != "sadaksathi-setup-2024":
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Wrong secret")
    from core.database import SessionLocal
    from models.user import User
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.phone == "9800000000").first()
        if not user:
            return {"error": "User 9800000000 not found"}
        user.is_admin = True
        db.commit()
        return {"ok": True, "message": f"User {user.name} ({user.phone}) is now admin"}
    finally:
        db.close()


@app.get("/api/stats", tags=["public"])
def get_stats():
    """Public stats for landing page."""
    from core.database import SessionLocal
    from models.report import Report, StatusEnum
    from models.user import User
    db = SessionLocal()
    try:
        total   = db.query(Report).count()
        fixed   = db.query(Report).filter(Report.status == StatusEnum.fixed).count()
        pending = db.query(Report).filter(Report.status == StatusEnum.pending).count()
        users   = db.query(User).count()
        return {
            "total_reports": total,
            "active_users": users,
            "fixed_roads": fixed,
            "pending_reports": pending,
        }
    finally:
        db.close()
