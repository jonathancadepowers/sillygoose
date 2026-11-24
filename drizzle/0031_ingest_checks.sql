CREATE TABLE "ingest_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL,
	"counts" jsonb,
	"events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text
);
