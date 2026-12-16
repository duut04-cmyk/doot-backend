-- Enforce at most one in-progress cancellation per delivery at the database
-- level, preventing concurrent cancel requests from both creating PROCESSING rows.
CREATE UNIQUE INDEX "DeliveryCancellation_one_processing_per_delivery"
  ON "DeliveryCancellation"("deliveryId")
  WHERE "status" = 'PROCESSING';
