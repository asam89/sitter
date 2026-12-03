-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "paymentReminderCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "paymentReminderSentAt" TIMESTAMP(3);
