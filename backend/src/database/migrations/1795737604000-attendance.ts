import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Attendance1795737604000 implements MigrationInterface {
  name = 'Attendance1795737604000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "attendance" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
        "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE CASCADE,
        "checked_in_at" timestamptz NOT NULL DEFAULT now(),
        "similarity_score" real NOT NULL,
        "matched_embedding_id" uuid REFERENCES "face_embeddings"("id") ON DELETE SET NULL,
        "source" text NOT NULL DEFAULT 'face',
        CONSTRAINT "attendance_event_member_uq" UNIQUE ("event_id", "member_id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "attendance_event_idx" ON "attendance" ("event_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "attendance_member_idx" ON "attendance" ("member_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "attendance_checked_in_at_idx" ON "attendance" ("checked_in_at" DESC)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "attendance"`);
  }
}
