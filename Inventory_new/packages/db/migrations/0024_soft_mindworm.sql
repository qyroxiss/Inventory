ALTER TABLE "owner_payment" DROP CONSTRAINT "owner_payment_account_id_auth_user_id_fk";
--> statement-breakpoint
ALTER TABLE "owner_payment" ALTER COLUMN "account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "owner_payment" ADD COLUMN "account_name" text;--> statement-breakpoint
ALTER TABLE "owner_payment" ADD COLUMN "account_email" text;--> statement-breakpoint
ALTER TABLE "owner_payment" ADD CONSTRAINT "owner_payment_account_id_auth_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."auth_user"("id") ON DELETE set null ON UPDATE no action;