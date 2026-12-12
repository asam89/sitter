-- AlterTable
ALTER TABLE "SitterProfile" ADD COLUMN "publicSearch" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "listingPaused" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "photoPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "showNeighbourhood" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "homeFsa" TEXT,
ADD COLUMN "availabilityUpdatedAt" TIMESTAMP(3);

-- Sitters who already agreed to show their photo on the public team page keep
-- it public; everyone else starts with it visible to signed-in parents only.
UPDATE "SitterProfile" SET "photoPublic" = "publicOptIn";

-- Best available guess at when each calendar was last touched.
UPDATE "SitterProfile" sp SET "availabilityUpdatedAt" = s.latest
FROM (SELECT "sitterProfileId", MAX("createdAt") AS latest FROM "AvailabilitySlot" GROUP BY 1) s
WHERE s."sitterProfileId" = sp.id;

-- CreateTable
CREATE TABLE "SearchLog" (
    "id" TEXT NOT NULL,
    "area" TEXT,
    "startsAt" TIMESTAMP(3),
    "hours" INTEGER,
    "children" INTEGER NOT NULL DEFAULT 1,
    "resultCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchLog_createdAt_idx" ON "SearchLog"("createdAt");
