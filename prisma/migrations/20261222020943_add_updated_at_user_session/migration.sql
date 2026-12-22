/*
  Warnings:

  - Added the required column `updated_at` to the `user_sessions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "user_sessions"
ADD COLUMN "updated_at" TIMESTAMPTZ;

UPDATE "user_sessions"
SET "updated_at" = "created_at";

ALTER TABLE "user_sessions"
ALTER COLUMN "updated_at" SET NOT NULL;
