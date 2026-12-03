-- CreateEnum
CREATE TYPE "CalendarEntryKind" AS ENUM ('EVENT', 'MEETING');

-- AlterTable
ALTER TABLE "visitors" ADD COLUMN     "paidOnlineAmountInr" DECIMAL(10,2),
ADD COLUMN     "paidOnlineAt" TIMESTAMP(3),
ADD COLUMN     "razorpayPaymentId" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "membershipMonths" INTEGER;

-- AlterTable
ALTER TABLE "razorpay_checkouts" ADD COLUMN     "adminNote" TEXT,
ADD COLUMN     "createdByUserId" TEXT,
ADD COLUMN     "membershipMonths" INTEGER;

-- AlterTable
ALTER TABLE "chief_guests" ADD COLUMN     "referredByMemberId" TEXT;

-- AlterTable
ALTER TABLE "consumers" ADD COLUMN     "email" TEXT,
ADD COLUMN     "siteProject" TEXT;

-- AlterTable
ALTER TABLE "calendar_events" ADD COLUMN     "kind" "CalendarEntryKind" NOT NULL DEFAULT 'EVENT';

-- CreateTable
CREATE TABLE "visitor_checkouts" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "amountInr" DECIMAL(10,2) NOT NULL,
    "linkId" TEXT NOT NULL,
    "linkUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "razorpayPaymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visitor_checkouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_visitors" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "companyName" TEXT NOT NULL,
    "businessActivity" TEXT NOT NULL,
    "description" TEXT,
    "metAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_visitors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visitor_checkouts_linkId_key" ON "visitor_checkouts"("linkId");

-- CreateIndex
CREATE INDEX "visitor_checkouts_visitorId_idx" ON "visitor_checkouts"("visitorId");

-- CreateIndex
CREATE INDEX "member_visitors_memberId_idx" ON "member_visitors"("memberId");

-- CreateIndex
CREATE INDEX "chief_guests_referredByMemberId_idx" ON "chief_guests"("referredByMemberId");

-- AddForeignKey
ALTER TABLE "visitor_checkouts" ADD CONSTRAINT "visitor_checkouts_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chief_guests" ADD CONSTRAINT "chief_guests_referredByMemberId_fkey" FOREIGN KEY ("referredByMemberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_visitors" ADD CONSTRAINT "member_visitors_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

