CREATE TYPE "public"."board_invite_link_kind" AS ENUM('member', 'guest');--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "board_invite_links" ADD COLUMN "kind" "board_invite_link_kind" DEFAULT 'member' NOT NULL;