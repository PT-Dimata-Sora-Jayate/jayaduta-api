/*
  Warnings:

  - Made the column `nik_encrypted` on table `users` required. This step will fail if there are existing NULL values in that column.
  - Made the column `nik_hash` on table `users` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "users" ALTER COLUMN "nik_encrypted" SET NOT NULL,
ALTER COLUMN "nik_hash" SET NOT NULL;
