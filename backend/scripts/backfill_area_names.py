"""
One-time backfill script: reverse-geocode every report that has no area_name.

Run from the backend directory:
    python scripts/backfill_area_names.py

Requirements:
  - DATABASE_URL and NOMINATIM_EMAIL env vars set (or in backend/.env)
  - httpx installed (pip install httpx)

Rate limit: 1 request / second (Nominatim usage policy).
Skips reports that already have area_name set.
Never raises — errors are logged per row and the script continues.
"""

import sys
import os
import time

# Allow imports from the backend root
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.database import SessionLocal
from core.geocode import reverse_geocode
from models.report import Report


def main():
    db = SessionLocal()
    try:
        rows = (
            db.query(Report)
            .filter(Report.area_name.is_(None))
            .order_by(Report.id)
            .all()
        )
        total = len(rows)
        print(f"[Backfill] {total} reports without area_name.")

        for i, report in enumerate(rows, 1):
            try:
                area = reverse_geocode(report.latitude, report.longitude)
                report.area_name = area
                db.commit()
                status = area or "(null — geocode returned nothing)"
                print(f"  [{i}/{total}] id={report.id} → {status}")
            except Exception as exc:
                db.rollback()
                print(f"  [{i}/{total}] id={report.id} ERROR: {exc}")

            # Nominatim: max 1 req/sec
            if i < total:
                time.sleep(1)

        print("[Backfill] Done.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
