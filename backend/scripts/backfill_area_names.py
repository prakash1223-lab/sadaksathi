"""
Backfill script: reverse-geocode every report and (over)write area_name + area_name_ne.

Runs against whatever DATABASE_URL is in .env (Supabase by default).

Run from the backend directory:
    python scripts/backfill_area_names.py

Options:
    --only-missing   Skip reports that already have area_name set (faster re-run).

Rate limit: 2 Nominatim requests per report (EN + NE), with a 1 s sleep between
them inside reverse_geocode().  Add a 1 s sleep between reports to stay at 1 req/s.

Never raises — errors are logged per row and the script continues.
"""

import sys
import os
import time
import argparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.database import SessionLocal
from core.geocode import reverse_geocode
from models.report import Report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--only-missing",
        action="store_true",
        help="Only process reports where area_name IS NULL",
    )
    args = parser.parse_args()

    db = SessionLocal()
    try:
        q = db.query(Report).order_by(Report.id)
        if args.only_missing:
            q = q.filter(Report.area_name.is_(None))

        rows = q.all()
        total = len(rows)
        print(f"[Backfill] {total} reports to process (only_missing={args.only_missing}).")

        for i, report in enumerate(rows, 1):
            try:
                en, ne = reverse_geocode(report.latitude, report.longitude)
                report.area_name    = en
                report.area_name_ne = ne
                db.commit()
                print(f"  [{i}/{total}] id={report.id} → EN: {en or '(null)'}  NE: {ne or '(null)'}")
            except Exception as exc:
                db.rollback()
                print(f"  [{i}/{total}] id={report.id} ERROR: {exc}")

            # reverse_geocode already sleeps 1 s between EN and NE requests.
            # Sleep 1 more second between reports to keep total rate ≤ 1 req/s.
            if i < total:
                time.sleep(1)

        print("[Backfill] Done.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
