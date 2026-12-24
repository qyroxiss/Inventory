CREATE TABLE "owner_payment" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "owner_payment_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"account_id" text NOT NULL,
	"paid_on" date NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"mode" text NOT NULL,
	"reference" text,
	"note" text,
	"plan_id" integer,
	"months" integer DEFAULT 0 NOT NULL,
	"valid_till_before" date,
	"valid_till_after" date,
	"by_email" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_plan" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "owner_plan_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"months" integer DEFAULT 12 NOT NULL,
	"price" numeric(12, 2) DEFAULT '0' NOT NULL,
	"max_companies" integer,
	"max_logins" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_plan_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "customer_id" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "gstin" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "plan_id" integer;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "max_companies" integer;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "max_logins" integer;--> statement-breakpoint
ALTER TABLE "auth_user" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "owner_payment" ADD CONSTRAINT "owner_payment_account_id_auth_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "owner_payment_account" ON "owner_payment" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "owner_payment_paid_on" ON "owner_payment" USING btree ("paid_on");--> statement-breakpoint
-- Starting plans (Super Admin, 2026-12-02); the Super Admin changes them in the Owner Panel.
INSERT INTO "owner_plan" ("name", "months", "price", "max_companies", "max_logins") VALUES
  ('Basic', 12, 6000, 1, 1),
  ('Standard', 12, 10000, 3, 3),
  ('Premium', 12, 18000, 10, 10);
