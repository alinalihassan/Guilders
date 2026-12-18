CREATE TABLE "account_balance" (
	"account_id" integer,
	"date" date,
	"value" numeric(19,4) NOT NULL,
	"units" numeric(19,8),
	"source" varchar(20) DEFAULT 'recorded' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_balance_pkey" PRIMARY KEY("account_id","date")
);
--> statement-breakpoint
CREATE TABLE "trade" (
	"id" serial PRIMARY KEY,
	"account_id" integer NOT NULL,
	"holding_id" integer,
	"symbol" varchar(60) NOT NULL,
	"name" varchar(100) NOT NULL,
	"traded_at" timestamp with time zone NOT NULL,
	"units" numeric(19,8) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"fee" numeric(19,4) DEFAULT '0' NOT NULL,
	"realized_gain" numeric(19,4),
	"currency" varchar(3) NOT NULL,
	"provider_trade_id" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trade_units_not_zero" CHECK ("units" <> 0),
	CONSTRAINT "trade_amount_not_negative" CHECK ("amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "transfer" (
	"outflow_id" integer PRIMARY KEY,
	"inflow_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfer_two_sides" CHECK ("outflow_id" <> "inflow_id")
);
--> statement-breakpoint
ALTER TABLE "institution_connection" ADD COLUMN "sync_status" varchar(20);--> statement-breakpoint
ALTER TABLE "institution_connection" ADD COLUMN "sync_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "institution_connection" ADD COLUMN "sync_error" varchar(300);--> statement-breakpoint
ALTER TABLE "institution_connection" ADD COLUMN "last_synced_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "trade_account_idx" ON "trade" ("account_id","traded_at");--> statement-breakpoint
CREATE INDEX "trade_holding_idx" ON "trade" ("holding_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trade_provider_unique" ON "trade" ("account_id","provider_trade_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_provider_unique" ON "transaction" ("account_id","provider_transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transfer_inflow_unique" ON "transfer" ("inflow_id");--> statement-breakpoint
ALTER TABLE "account_balance" ADD CONSTRAINT "account_balance_account_id_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "trade" ADD CONSTRAINT "trade_account_id_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "trade" ADD CONSTRAINT "trade_holding_id_account_id_fkey" FOREIGN KEY ("holding_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "trade" ADD CONSTRAINT "trade_currency_currency_code_fkey" FOREIGN KEY ("currency") REFERENCES "currency"("code");--> statement-breakpoint
ALTER TABLE "transfer" ADD CONSTRAINT "transfer_outflow_id_transaction_id_fkey" FOREIGN KEY ("outflow_id") REFERENCES "transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "transfer" ADD CONSTRAINT "transfer_inflow_id_transaction_id_fkey" FOREIGN KEY ("inflow_id") REFERENCES "transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;