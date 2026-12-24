ALTER TABLE "auth_user" ADD COLUMN "folder" text;--> statement-breakpoint
ALTER TABLE "auth_user" ADD CONSTRAINT "auth_user_folder_unique" UNIQUE("folder");