"""Shared helper to create notifications."""
from typing import Optional
from sqlalchemy.orm import Session
from models.notification import Notification


def create_notification(
    db: Session,
    user_id: int,
    report_id: Optional[int],
    notif_type: str,
    message: str,
    post_id: Optional[int] = None,
):
    n = Notification(
        user_id=user_id,
        report_id=report_id,
        post_id=post_id,
        type=notif_type,
        message=message,
    )
    db.add(n)
    # caller must commit
