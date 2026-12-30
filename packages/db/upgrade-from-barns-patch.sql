-- Run ONCE, before db:migrate, on a database that used the earlier barns patch.
-- It forgets that patch's migration record so the newer upstream migrations
-- (0125 to 0127) are not skipped. No table or practice data is changed.
DELETE FROM drizzle.__drizzle_migrations WHERE created_at >= 1798408830305;
