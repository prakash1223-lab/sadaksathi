"""
Backfill category / subcategory for legacy reports that have category=NULL.

Logic (mirrors docs/category-backfill.sql):
  1. Known damage_type values map directly to (roads, <damage_type>).
  2. Everything else  →  (roads, other).

Run from the backend directory:
    python scripts/backfill_categories.py
"""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from core.database import SessionLocal
from models.report import Report

LEGACY_MAP = {
    'pothole':        ('roads', 'pothole'),
    'crack':          ('roads', 'crack'),
    'broken_surface': ('roads', 'broken_surface'),
    'waterlogging':   ('roads', 'waterlogging'),
    'other':          ('roads', 'other'),
}

def run():
    db = SessionLocal()
    try:
        reports = db.query(Report).filter(Report.category == None).all()
        print(f"Found {len(reports)} reports with category=NULL")

        updated = 0
        for r in reports:
            cat, sub = LEGACY_MAP.get(r.damage_type or '', ('roads', 'other'))
            r.category    = cat
            r.subcategory = sub
            print(f"  id={r.id:>4}  damage_type={str(r.damage_type):<20}  → {cat}/{sub}")
            updated += 1

        db.commit()
        print(f"\nUpdated {updated} rows.")

        # Verify
        remaining = db.query(Report).filter(Report.category == None).count()
        print(f"Remaining NULL category rows: {remaining}")
    finally:
        db.close()

if __name__ == '__main__':
    run()
