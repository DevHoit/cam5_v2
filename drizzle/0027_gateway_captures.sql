CREATE TABLE "gateway_captures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gateway_id" uuid NOT NULL,
	"requested_by" uuid,
	"status" varchar(20) DEFAULT 'requested' NOT NULL,
	"duration_seconds" integer NOT NULL,
	"scan_start" integer NOT NULL,
	"scan_end" integer NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"size_bytes" integer,
	"content" text
);
--> statement-breakpoint
ALTER TABLE "gateway_captures" ADD CONSTRAINT "gateway_captures_gateway_id_gateways_id_fk" FOREIGN KEY ("gateway_id") REFERENCES "public"."gateways"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_captures" ADD CONSTRAINT "gateway_captures_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gateway_captures_gateway_requested_idx" ON "gateway_captures" USING btree ("gateway_id","requested_at");