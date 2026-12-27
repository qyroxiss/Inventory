ALTER TABLE "companies" ADD COLUMN "sales_mrp" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "mrp" numeric(14, 2) DEFAULT '0' NOT NULL;