CREATE TABLE "claims" (
	"id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"claim_no" text NOT NULL,
	"claim_date" date NOT NULL,
	"cust_code" text,
	"cust_name" text NOT NULL,
	"mobile" text,
	"vehicle_no" text,
	"supplier" text,
	"tyre_size" text,
	"serial_no" text,
	"bill_no" text,
	"bill_date" date,
	"bill_file" text,
	"bill_file_name" text,
	"adv" text,
	"out_date" date,
	"claim_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"service_charge" numeric(14, 2) DEFAULT '0' NOT NULL,
	"sale_bill_no" text,
	"status" text DEFAULT 'Pending' NOT NULL,
	"received_date" date,
	"recv_part_code" text,
	"recv_serial" text,
	"remark" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"modified_by" text,
	"modified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "serial_trn" (
	"id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"voucher_id" uuid,
	"kind" text NOT NULL,
	"ref_no" text NOT NULL,
	"line_no" integer DEFAULT 0 NOT NULL,
	"trn_date" date NOT NULL,
	"part_code" text NOT NULL,
	"godown_code" text,
	"serial_no" text NOT NULL,
	"dir" integer NOT NULL,
	"is_new" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "serial_billing" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "return_lines" ADD COLUMN "serials" text;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "serials" text;--> statement-breakpoint
ALTER TABLE "stock_items" ADD COLUMN "serial_no" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_items" ADD COLUMN "is_service" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_journal_lines" ADD COLUMN "serials" text;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serial_trn" ADD CONSTRAINT "serial_trn_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serial_trn" ADD CONSTRAINT "serial_trn_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "claims_book_no" ON "claims" USING btree ("book_id","claim_no");--> statement-breakpoint
CREATE INDEX "claims_book_date" ON "claims" USING btree ("book_id","claim_date");--> statement-breakpoint
CREATE INDEX "serial_trn_book_serial" ON "serial_trn" USING btree ("book_id","serial_no");--> statement-breakpoint
CREATE UNIQUE INDEX "serial_trn_book_new" ON "serial_trn" USING btree ("book_id","serial_no") WHERE "serial_trn"."is_new";--> statement-breakpoint
CREATE INDEX "serial_trn_book_part" ON "serial_trn" USING btree ("book_id","part_code");--> statement-breakpoint
CREATE INDEX "serial_trn_voucher" ON "serial_trn" USING btree ("voucher_id");--> statement-breakpoint
CREATE INDEX "serial_trn_book_kind_ref" ON "serial_trn" USING btree ("book_id","kind","ref_no");