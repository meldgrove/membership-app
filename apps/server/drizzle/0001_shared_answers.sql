-- One set of answers per round instead of one per person. Answers of single
-- people cannot become an answer of the organization, so they are deleted.
-- The results of closed rounds stay.
DELETE FROM "inbox_items" WHERE "type" = 'low_participation';--> statement-breakpoint
DROP TABLE "answers";--> statement-breakpoint
DROP TABLE "submissions";--> statement-breakpoint
CREATE TABLE "answers" (
	"round_id" uuid NOT NULL,
	"statement_id" uuid NOT NULL,
	"value" smallint,
	"applies" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "answers_round_id_statement_id_pk" PRIMARY KEY("round_id","statement_id"),
	CONSTRAINT "answers_value" CHECK ("answers"."value" between 1 and 5),
	CONSTRAINT "answers_applies" CHECK ("answers"."applies" or "answers"."value" is null)
);
--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "invited";
