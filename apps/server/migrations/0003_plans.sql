CREATE TABLE "plan_exercises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"plan_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" double precision NOT NULL,
	"set_count" integer NOT NULL,
	"target" text NOT NULL,
	"note" text NOT NULL,
	"superset_id" uuid,
	"weight" integer,
	"reps" integer,
	"duration" integer,
	"distance" integer,
	"kcal" integer
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"note" text NOT NULL,
	"position" double precision NOT NULL,
	"prefill" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "target" text;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "superset_id" uuid;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "plan_exercises" ADD CONSTRAINT "plan_exercises_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_exercises_profile_rev" ON "plan_exercises" USING btree ("profile_id","rev");--> statement-breakpoint
CREATE INDEX "plans_profile_rev" ON "plans" USING btree ("profile_id","rev");