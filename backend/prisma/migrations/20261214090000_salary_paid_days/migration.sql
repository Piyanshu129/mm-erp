-- Days a salary pays for: net = gross / days in the month x paid days - advances.
ALTER TABLE "salary_payments" ADD COLUMN "paid_days" DECIMAL(5,1);
