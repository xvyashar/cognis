import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Events1795737603000 implements MigrationInterface {
  name = 'Events1795737603000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" text NOT NULL,
        "description" text,
        "starts_at" timestamptz NOT NULL,
        "ends_at" timestamptz NOT NULL,
        "is_open" boolean NOT NULL DEFAULT true,
        "is_repeating" boolean NOT NULL DEFAULT false,
        "repeat_days" integer[] NOT NULL DEFAULT '{}',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "events_starts_at_idx" ON "events" ("starts_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE "event_members" (
        "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
        "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE CASCADE,
        PRIMARY KEY ("event_id", "member_id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "event_members_member_idx" ON "event_members" ("member_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "event_members"`);
    await queryRunner.query(`DROP TABLE "events"`);
  }
}
