-- Bills are known by their estimate number; the automatic INV- number is gone.
DROP INDEX IF EXISTS "invoices_invoice_number_key";
ALTER TABLE "invoices" DROP COLUMN "invoice_number";
