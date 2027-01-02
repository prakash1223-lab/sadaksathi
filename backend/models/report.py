from sqlalchemy import Column, Integer, String, Float, Text, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum
from core.database import Base

class SeverityEnum(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"

class StatusEnum(str, enum.Enum):
    pending = "pending"
    in_progress = "in_progress"
    fixed = "fixed"

class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    address = Column(String, nullable=True)        # user-supplied free text
    area_name = Column(String(255), nullable=True) # reverse-geocoded short name EN, e.g. "Chabahil, Kathmandu"
    area_name_ne = Column(String(255), nullable=True) # reverse-geocoded short name NE, e.g. "चाबहिल, काठमाडौँ"
    # Use String instead of Enum so it works on both SQLite and PostgreSQL
    severity = Column(String(20), nullable=False, default="medium")
    status   = Column(String(20), nullable=False, default="pending")
    damage_type = Column(String, nullable=True)
    photo_url = Column(String, nullable=True)
    after_photo_url = Column(String, nullable=True)   # uploaded by admin when marking fixed
    upvotes = Column(Integer, default=0)
    ai_confidence = Column(Float, nullable=True)
    fixed_at = Column(DateTime(timezone=True), nullable=True)
    # Wizard v2 — category taxonomy columns (nullable; not used by /report/new)
    category = Column(String(50), nullable=True)
    subcategory = Column(String(50), nullable=True)
    affected = Column(String(255), nullable=True)
    # Wizard v2 — anonymous & extra photo columns (nullable on old rows; DB default=false for is_anonymous)
    is_anonymous = Column(Boolean, nullable=True, default=False, server_default='false')
    is_hidden = Column(Boolean, nullable=True, default=False, server_default='false')
    landmark = Column(String(120), nullable=True)
    extra_photo_urls = Column(Text, nullable=True)   # JSON array of strings, e.g. '["url2","url3"]'
    ai_category = Column(String(50), nullable=True)
    ai_subcategory = Column(String(50), nullable=True)
    municipality = Column(String(50), nullable=True)
    ward = Column(Integer, nullable=True)
    reporter_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    reporter      = relationship("User",         back_populates="reports")
    notifications = relationship("Notification", back_populates="report")
    comments      = relationship("Comment",      back_populates="report", cascade="all, delete-orphan")
    reviews       = relationship("Review",       back_populates="report", cascade="all, delete-orphan")
