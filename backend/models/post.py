from sqlalchemy import Column, Integer, String, Float, Text, DateTime, ForeignKey, Boolean, Index
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from core.database import Base


class Post(Base):
    """A community post for the Explore page.

    NOT a report: no map pin requirement, no severity, no status. A person
    writes a local problem and neighbours reply with suggestions.
    """

    __tablename__ = "posts"

    id                = Column(Integer, primary_key=True, index=True)
    user_id           = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    text              = Column(String(500), nullable=False)
    topic             = Column(String(20), nullable=False)
    area_name         = Column(String(120), nullable=False)
    latitude          = Column(Float, nullable=True)
    longitude         = Column(Float, nullable=True)
    # JSON list of photo urls (max 3), stored as TEXT like reports.extra_photo_urls
    photo_urls        = Column(Text, nullable=True)
    is_hidden         = Column(Boolean, nullable=False, default=False, server_default='false')
    is_solved         = Column(Boolean, nullable=False, default=False, server_default='false')
    solved_at         = Column(DateTime(timezone=True), nullable=True)
    # Plain integer on purpose: NO foreign key (avoid circular dependency
    # between posts and suggestions tables).
    best_suggestion_id = Column(Integer, nullable=True)
    municipality      = Column(String(50), nullable=True)
    ward              = Column(Integer, nullable=True)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())

    user         = relationship("User")
    suggestions  = relationship("Suggestion", back_populates="post", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_posts_created_at", "created_at"),
    )
