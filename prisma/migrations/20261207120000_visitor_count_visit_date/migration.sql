-- Additive: /visit lets a visitor book 1-5 people and pick a calendar date.
ALTER TABLE "visitors" ADD COLUMN "visitorCount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "visitors" ADD COLUMN "visitDate" TIMESTAMP(3);
