DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "glucose_readings"
        GROUP BY "user_id", "date", "slot"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Cannot enforce one reading per slot/day: duplicate user/date/slot readings exist.';
    END IF;
END $$;

ALTER TYPE "reading_slot" RENAME VALUE 'AFTER_BREAKFAST' TO 'AFTERNOON';
ALTER TYPE "reading_slot" RENAME VALUE 'AFTER_LUNCH' TO 'EVENING';
ALTER TYPE "reading_slot" RENAME VALUE 'AFTER_DINNER' TO 'NIGHT';

CREATE UNIQUE INDEX "glucose_readings_user_id_date_slot_key"
ON "glucose_readings"("user_id", "date", "slot");
