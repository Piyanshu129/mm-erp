-- Money received for work done without a job card (jump start, electrical fault...).
CREATE TABLE "outside_works" (
    "id" SERIAL NOT NULL,
    "work_date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "customer_name" TEXT,
    "mobile" TEXT,
    "vehicle_number" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_mode" TEXT,
    "reference" TEXT,
    "received_by" TEXT,
    "notes" TEXT,
    "created_by_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outside_works_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "outside_works_work_date_idx" ON "outside_works"("work_date");
ALTER TABLE "outside_works" ADD CONSTRAINT "outside_works_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
