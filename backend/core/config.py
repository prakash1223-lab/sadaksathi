import os
from pydantic_settings import BaseSettings

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_ENV_FILE    = os.path.join(_BACKEND_DIR, ".env")

# Render sets RENDER=true; Railway sets RAILWAY_ENVIRONMENT.
# On either platform the filesystem is ephemeral, so use /tmp for uploads
# and expect DATABASE_URL to be provided via env var.
_IS_CLOUD = (
    os.environ.get("RENDER") is not None
    or os.environ.get("RAILWAY_ENVIRONMENT") is not None
)
_DEFAULT_DB     = "sqlite:///./sadaksathi.db" if _IS_CLOUD else f"sqlite:///{os.path.join(_BACKEND_DIR, 'sadaksathi.db')}"
_DEFAULT_UPLOAD = "/tmp/uploads" if _IS_CLOUD else os.path.join(_BACKEND_DIR, "uploads")


class Settings(BaseSettings):
    DATABASE_URL: str = _DEFAULT_DB
    SECRET_KEY: str = "change-this-secret-key-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    UPLOAD_DIR: str = _DEFAULT_UPLOAD
    ANTHROPIC_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_KEY: str = ""
    NOMINATIM_EMAIL: str = "lightbhandari12@gmail.com"
    GOOGLE_CLIENT_ID: str = ""
    SPARROW_TOKEN: str = ""
    SPARROW_FROM: str = "Demo"
    REQUIRE_PHONE_OTP: bool = False

    model_config = {"env_file": _ENV_FILE, "env_file_encoding": "utf-8", "extra": "ignore"}

    @property
    def gemini_key(self) -> str:
        """Always read from live env var first, then .env file value."""
        live = os.environ.get("GEMINI_API_KEY", "").strip()
        if live:
            return live
        # Re-read .env file directly in case it changed after startup
        try:
            with open(_ENV_FILE) as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("GEMINI_API_KEY="):
                        return line.split("=", 1)[1].strip()
        except Exception:
            pass
        return self.GEMINI_API_KEY


settings = Settings()

os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
