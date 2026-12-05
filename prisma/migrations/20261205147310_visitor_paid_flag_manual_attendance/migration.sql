-- AlterTable
ALTER TABLE "visitors" ADD COLUMN     "markedPaidAt" TIMESTAMP(3),
ADD COLUMN     "markedPaidByUserId" TEXT;

-- AlterTable
ALTER TABLE "visitor_attendances" ADD COLUMN     "manualEntryAt" TIMESTAMP(3),
ADD COLUMN     "manualEntryByUserId" TEXT;
