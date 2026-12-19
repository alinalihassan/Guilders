ALTER TABLE "transaction_tag" ADD COLUMN "by_rule" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "merchant_by_rule" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "merchant_before_rule" integer;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_merchant_before_rule_merchant_id_fkey" FOREIGN KEY ("merchant_before_rule") REFERENCES "merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;