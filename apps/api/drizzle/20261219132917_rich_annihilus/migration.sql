CREATE TABLE "recurring_plan" (
	"id" serial PRIMARY KEY,
	"user_id" text NOT NULL,
	"merchant_id" integer,
	"transaction_id" integer,
	"cadence" varchar(20) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"date" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "recurring_plan_user_idx" ON "recurring_plan" ("user_id");--> statement-breakpoint
CREATE INDEX "recurring_plan_transaction_idx" ON "recurring_plan" ("transaction_id");--> statement-breakpoint
ALTER TABLE "recurring_plan" ADD CONSTRAINT "recurring_plan_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "recurring_plan" ADD CONSTRAINT "recurring_plan_merchant_id_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "recurring_plan" ADD CONSTRAINT "recurring_plan_transaction_id_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "recurring_plan" ADD CONSTRAINT "recurring_plan_currency_currency_code_fkey" FOREIGN KEY ("currency") REFERENCES "currency"("code");