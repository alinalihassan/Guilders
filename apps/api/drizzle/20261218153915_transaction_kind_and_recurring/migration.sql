CREATE TABLE "recurring_decision" (
	"user_id" text,
	"key" varchar(255),
	"status" varchar(20) NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_decision_pkey" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
DROP INDEX "transaction_id_idx";--> statement-breakpoint
DROP INDEX "transaction_account_idx";--> statement-breakpoint
DROP INDEX "account_id_idx";--> statement-breakpoint
DROP INDEX "category_id_idx";--> statement-breakpoint
DROP INDEX "document_id_idx";--> statement-breakpoint
DROP INDEX "institution_connection_id_idx";--> statement-breakpoint
DROP INDEX "institution_id_idx";--> statement-breakpoint
DROP INDEX "provider_connection_id_idx";--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "category_source" varchar(20);--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "kind" varchar(20) DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "reviewed_at" timestamp;--> statement-breakpoint
CREATE INDEX "transaction_account_timestamp_idx" ON "transaction" ("account_id","timestamp");--> statement-breakpoint
ALTER TABLE "recurring_decision" ADD CONSTRAINT "recurring_decision_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;