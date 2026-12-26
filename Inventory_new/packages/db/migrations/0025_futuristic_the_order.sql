CREATE TABLE "bank_dates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"acc_code" text NOT NULL,
	"vchr_type" text NOT NULL,
	"vchr_no" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"bank_date" date NOT NULL,
	"saved_by" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_formats" (
	"id" uuid PRIMARY KEY NOT NULL,
	"book_id" uuid NOT NULL,
	"acc_code" text NOT NULL,
	"file_name" text DEFAULT '' NOT NULL,
	"columns" jsonb NOT NULL,
	"names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"saved_by" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "purchase_mrp" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_lines" ADD COLUMN "mrp" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_dates" ADD CONSTRAINT "bank_dates_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_formats" ADD CONSTRAINT "supplier_formats_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_dates_entry" ON "bank_dates" USING btree ("book_id","acc_code","vchr_type","vchr_no");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_formats_book_acc" ON "supplier_formats" USING btree ("book_id","acc_code");