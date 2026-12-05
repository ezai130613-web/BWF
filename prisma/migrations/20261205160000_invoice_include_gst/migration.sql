-- Invoices can be issued without GST lines (additive; existing invoices keep GST).
ALTER TABLE "invoices" ADD COLUMN "includeGst" BOOLEAN NOT NULL DEFAULT true;
