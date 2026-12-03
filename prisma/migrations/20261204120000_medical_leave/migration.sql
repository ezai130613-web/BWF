-- CreateTable
CREATE TABLE "medical_leaves" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "certificateUrl" TEXT,
    "note" TEXT,
    "showInRoster" BOOLEAN NOT NULL,
    "showInUnpaid" BOOLEAN NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medical_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "medical_leaves_memberId_idx" ON "medical_leaves"("memberId");

-- CreateIndex
CREATE INDEX "medical_leaves_fromDate_toDate_idx" ON "medical_leaves"("fromDate", "toDate");

-- AddForeignKey
ALTER TABLE "medical_leaves" ADD CONSTRAINT "medical_leaves_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

