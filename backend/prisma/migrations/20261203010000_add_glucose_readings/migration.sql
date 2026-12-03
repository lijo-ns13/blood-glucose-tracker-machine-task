CREATE TYPE "reading_slot" AS ENUM ('MORNING', 'AFTER_BREAKFAST', 'AFTER_LUNCH', 'AFTER_DINNER');

CREATE TABLE "glucose_readings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slot" "reading_slot" NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "glucose_readings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "glucose_readings_user_id_date_id_idx" ON "glucose_readings"("user_id", "date", "id");
CREATE INDEX "glucose_readings_user_id_slot_date_id_idx" ON "glucose_readings"("user_id", "slot", "date", "id");

ALTER TABLE "glucose_readings"
ADD CONSTRAINT "glucose_readings_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
