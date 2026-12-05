"""
Backfill script: for every report that has damage_type set but category IS NULL,
map damage_type → (category, subcategory) using LEGACY_TYPE_MAP and update the row.

Run from the backend directory:
    python scripts/backfill_categories.py

Prints a summary: N rows updated, M rows skipped (unknown damage_type).
"""

import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.database import SessionLocal
from core.categories import LEGACY_TYPE_MAP
from models.report import Report


def main():
    db = SessionLocal()
    try:
        rows = (
            db.query(Report)
            .filter(Report.damage_type.isnot(None), Report.category.is_(None))
            .all()
        )

        total = len(rows)
        updated = 0
        skipped = 0

        print(f"[Backfill] {total} reports with damage_type set and category NULL.")

        for report in rows:
            mapping = LEGACY_TYPE_MAP.get(report.damage_type)
            if mapping:
                category, subcategory = mapping
                report.category = category
                report.subcategory = subcategory
                updated += 1
            else:
                skipped += 1
                print(
                    f"  [Skip] id={report.id} damage_type={report.damage_type!r} not in LEGACY_TYPE_MAP"
                )

        if updated:
            db.commit()

        print(f"[Backfill] Done. {updated} rows updated, {skipped} rows skipped (unknown damage_type).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
