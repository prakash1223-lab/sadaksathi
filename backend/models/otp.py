from sqlalchemy import Column, Integer, String, DateTime, Index
from sqlalchemy.sql import func
from core.database import Base


class PhoneOtp(Base):
    __tablename__ = "phone_otps"

    id = Column(Integer, primary_key=True)
    phone = Column(String(10), nullable=False)
    purpose = Column(String(10), nullable=False)
    code_hash = Column(String(64), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    used_at = Column(DateTime(timezone=True), nullable=True)
    sent_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (
        Index("ix_phone_otps_phone_sent_at", "phone", "sent_at"),
    )
