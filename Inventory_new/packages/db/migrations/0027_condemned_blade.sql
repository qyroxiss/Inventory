CREATE TABLE "owner_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"support_name" text DEFAULT '' NOT NULL,
	"support_phone" text DEFAULT '' NOT NULL,
	"business_name" text DEFAULT '' NOT NULL,
	"business_address" text DEFAULT '' NOT NULL,
	"business_gstin" text DEFAULT '' NOT NULL,
	"upi_id" text DEFAULT '' NOT NULL,
	"notice" text DEFAULT '' NOT NULL,
	"notice_till" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "owner_payment" ADD COLUMN "charged" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "last_sign_in" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "trial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Payments entered before balances existed were for their whole price: nothing is due on them.
UPDATE "owner_payment" SET "charged" = "amount";--> statement-breakpoint
UPDATE "auth_user" SET "last_sign_in" = (SELECT max("updated_at") FROM "auth_session" WHERE "auth_session"."user_id" = "auth_user"."id");
