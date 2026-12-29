CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"time_zone" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "agents_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "suggestions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"reason" text NOT NULL,
	"agent" text NOT NULL,
	"changes" jsonb NOT NULL,
	"status" text NOT NULL,
	"skipped" jsonb NOT NULL,
	"answer" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "focus" boolean;--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "hints_off" boolean;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agents_profile" ON "agents" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "suggestions_profile_rev" ON "suggestions" USING btree ("profile_id","rev");