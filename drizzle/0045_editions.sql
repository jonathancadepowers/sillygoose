-- Issues of the report written by the job (src/worker/edition-write.ts), kept in the database so
-- that a new one shows on the site with no deploy. A draft (no number) opens for an administrator
-- alone; publishing numbers it and makes it public. Issue 01 stays a file in content/editions.
CREATE TABLE "editions" (
	"slug" text PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"number" integer,
	"window_from" text NOT NULL,
	"window_to" text NOT NULL,
	"model" text NOT NULL,
	"content" jsonb NOT NULL,
	"cost_usd" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "editions_number" ON "editions" USING btree ("number");
