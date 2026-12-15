from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from core.database import Base


class Suggestion(Base):
    """A neighbour's reply to a community post."""

    __tablename__ = "suggestions"

    id         = Column(Integer, primary_key=True, index=True)
    post_id    = Column(Integer, ForeignKey("posts.id"), nullable=False, index=True)
    user_id    = Column(Integer, ForeignKey("users.id"), nullable=False)
    text       = Column(String(500), nullable=False)
    is_hidden  = Column(Boolean, nullable=False, default=False, server_default='false')
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    parent_id  = Column(Integer, ForeignKey('suggestions.id'), nullable=True, index=True)

    post     = relationship("Post", back_populates="suggestions")
    user     = relationship("User")
    children = relationship('Suggestion', back_populates='parent', foreign_keys='[Suggestion.parent_id]')
    parent   = relationship('Suggestion', back_populates='children', foreign_keys='[Suggestion.parent_id]', remote_side='[Suggestion.id]')
