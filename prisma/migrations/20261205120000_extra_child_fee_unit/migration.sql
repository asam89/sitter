-- CreateEnum
CREATE TYPE "ExtraChildFeeUnit" AS ENUM ('PER_BOOKING', 'PER_HOUR');

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN "extraChildFeeUnit" "ExtraChildFeeUnit" NOT NULL DEFAULT 'PER_BOOKING';
