ALTER TABLE "transaction" ADD COLUMN "rule_id" integer;--> statement-breakpoint
CREATE INDEX "transaction_rule_idx" ON "transaction" ("rule_id");--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_rule_id_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "rule"("id") ON DELETE SET NULL ON UPDATE CASCADE;