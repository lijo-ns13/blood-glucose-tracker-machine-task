ALTER TABLE "users"
    ADD COLUMN "email_verified" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "email_verification_otp_hash" TEXT,
    ADD COLUMN "email_verification_otp_expires_at" TIMESTAMP(3),
    ADD COLUMN "email_verification_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "email_verification_last_sent_at" TIMESTAMP(3),
    ADD COLUMN "email_verification_resend_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "email_verification_resend_window_started_at" TIMESTAMP(3);

CREATE INDEX "users_email_verified_idx" ON "users"("email_verified");
