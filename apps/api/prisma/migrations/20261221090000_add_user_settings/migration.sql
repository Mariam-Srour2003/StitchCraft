-- AlterTable: stitching defaults saved on the account, so they follow the user between devices.
ALTER TABLE "users" ADD COLUMN "settings" JSONB,
ADD COLUMN "settingsUpdatedAt" TIMESTAMP(3);
