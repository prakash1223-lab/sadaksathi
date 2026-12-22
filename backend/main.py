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
    title="Tole Sathi API",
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
from routes.flags import router as flags_router
from routes.admin_flags import router as admin_flags_router
from routes.posts import router as posts_router
from routes.otp import router as otp_router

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
app.include_router(flags_router, prefix="/api")
app.include_router(admin_flags_router, prefix="/api")
app.include_router(posts_router, prefix="/api")
app.include_router(otp_router, prefix="/api")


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
                # Feature: moderation — hidden state for reports and comments
                "ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false",
                "ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false",
                # Feature: G1 — replies to suggestions
                "ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS parent_id INTEGER",
                # Feature: G1 — post_id on notifications
                "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS post_id INTEGER",
                # Feature: profile avatars
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT",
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
        print("🛣️  Tole Sathi API started!")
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
        "app": "Tole Sathi API",
        "version": "1.0.0",
        "message": "Road Quality Reporting System for Nepal 🇳🇵",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.get("/api/stats", tags=["public"])
def get_stats():
    """Public stats for landing page."""
    from core.database import SessionLocal
    from models.report import Report, StatusEnum
    from models.user import User
    from core.privacy import sql_exclude_anonymous
    db = SessionLocal()
    try:
        total = (
            db.query(Report)
            .filter(sql_exclude_anonymous())
            .count()
        )
        fixed = (
            db.query(Report)
            .filter(
                Report.status == StatusEnum.fixed,
                sql_exclude_anonymous(),
            )
            .count()
        )
        pending = (
            db.query(Report)
            .filter(
                Report.status == StatusEnum.pending,
                sql_exclude_anonymous(),
            )
            .count()
        )
        users   = db.query(User).count()
        return {
            "total_reports": total,
            "active_users": users,
            "fixed_roads": fixed,
            "pending_reports": pending,
        }
    finally:
        db.close()
