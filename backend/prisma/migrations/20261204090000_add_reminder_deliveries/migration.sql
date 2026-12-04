CREATE TYPE "reminder_delivery_status" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'SKIPPED', 'FAILED');

CREATE TABLE "reminder_deliveries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slot" "reading_slot" NOT NULL,
    "status" "reminder_delivery_status" NOT NULL DEFAULT 'PENDING',
    "last_error" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reminder_deliveries_user_id_date_slot_key"
    ON "reminder_deliveries"("user_id", "date", "slot");
CREATE INDEX "reminder_deliveries_status_updated_at_idx"
    ON "reminder_deliveries"("status", "updated_at");

ALTER TABLE "reminder_deliveries"
    ADD CONSTRAINT "reminder_deliveries_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
