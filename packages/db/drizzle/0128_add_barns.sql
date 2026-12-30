-- Safe to re-run: some databases already have these from the earlier barns patch.
CREATE TABLE IF NOT EXISTS "barns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"practice_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"address" text,
	"city" varchar(128),
	"state" varchar(64),
	"zip" varchar(16),
	"contact_name" varchar(255),
	"contact_phone" varchar(32),
	"access_notes" text
);
--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "barn_id" uuid;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'barns_practice_id_practices_id_fk') THEN
    ALTER TABLE "barns" ADD CONSTRAINT "barns_practice_id_practices_id_fk" FOREIGN KEY ("practice_id") REFERENCES "public"."practices"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "barns_practice_id_uq" ON "barns" USING btree ("practice_id","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "barns_practice_idx" ON "barns" USING btree ("practice_id","deleted_at");--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patients_practice_barn_fk') THEN
    ALTER TABLE "patients" ADD CONSTRAINT "patients_practice_barn_fk" FOREIGN KEY ("practice_id","barn_id") REFERENCES "public"."barns"("practice_id","id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patients_barn_idx" ON "patients" USING btree ("practice_id","barn_id");
