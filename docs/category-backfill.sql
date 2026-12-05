-- Category backfill for legacy reports (category IS NULL)
-- Run AFTER docs/severity-migration.sql
--
-- Step 1: map known damage_types onto the v2 category taxonomy
UPDATE reports
SET
    category    = 'roads',
    subcategory = damage_type   -- pothole / crack / broken_surface / waterlogging / other
WHERE
    category IS NULL
    AND damage_type IN ('pothole', 'crack', 'broken_surface', 'waterlogging', 'other');

-- Step 2: any remaining rows with no category and no mappable damage_type
--         fall back to roads / other (the most common civic issue type)
UPDATE reports
SET
    category    = 'roads',
    subcategory = 'other'
WHERE
    category IS NULL;

-- Verify: should return 0 rows after the above
-- SELECT id, title, category, subcategory, damage_type FROM reports WHERE category IS NULL;
