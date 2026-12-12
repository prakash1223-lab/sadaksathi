from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint, Index
from sqlalchemy.sql import func
from core.database import Base


class Flag(Base):
    __tablename__ = "flags"

    id          = Column(Integer, primary_key=True, index=True)
    target_type = Column(String(20), nullable=False)   # "report" or "comment"
    target_id   = Column(Integer, nullable=False)
    flagger_id  = Column(Integer, ForeignKey("users.id"), nullable=False)
    reason      = Column(String(30), nullable=False)   # spam|abuse|personal_info|false_info|other
    details     = Column(String(300), nullable=True)
    status      = Column(String(20), nullable=False, default="open")   # "open" or "done"
    resolution  = Column(String(20), nullable=True)    # "hidden"|"dismissed"|"restored"
    resolved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("flagger_id", "target_type", "target_id", name="uq_flag_once"),
        Index("ix_flags_target", "target_type", "target_id"),
    )
