CREATE TABLE "board_invite_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"token" varchar(64) NOT NULL,
	"role" "board_role" DEFAULT 'editor' NOT NULL,
	"created_by" varchar(256) NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_invite_links_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "board_invite_links" ADD CONSTRAINT "board_invite_links_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_invite_links" ADD CONSTRAINT "board_invite_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_invite_links_board_id_idx" ON "board_invite_links" USING btree ("board_id");