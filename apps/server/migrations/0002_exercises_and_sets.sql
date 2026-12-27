CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"category_id" uuid,
	"metrics" text[] NOT NULL,
	"load_mode" text NOT NULL,
	"note" text NOT NULL,
	"rest_seconds" integer
);
--> statement-breakpoint
CREATE TABLE "sets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"workout_exercise_id" uuid NOT NULL,
	"position" double precision NOT NULL,
	"kind" text NOT NULL,
	"weight" integer,
	"reps" integer,
	"duration" integer,
	"distance" integer,
	"kcal" integer,
	"note" text NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workout_exercises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"rev" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"workout_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" double precision NOT NULL,
	"note" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "body_weight" integer;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sets" ADD CONSTRAINT "sets_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_profile_rev" ON "categories" USING btree ("profile_id","rev");--> statement-breakpoint
CREATE INDEX "exercises_profile_rev" ON "exercises" USING btree ("profile_id","rev");--> statement-breakpoint
CREATE INDEX "sets_profile_rev" ON "sets" USING btree ("profile_id","rev");--> statement-breakpoint
CREATE INDEX "workout_exercises_profile_rev" ON "workout_exercises" USING btree ("profile_id","rev");