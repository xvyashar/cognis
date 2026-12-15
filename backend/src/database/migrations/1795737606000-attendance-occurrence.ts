import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AttendanceOccurrence1795737606000 implements MigrationInterface {
  name = 'AttendanceOccurrence1795737606000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendance" ADD COLUMN "occurrence_date" date`,
    );
    await queryRunner.query(
      `UPDATE "attendance" SET "occurrence_date" = "checked_in_at"::date WHERE "event_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendance" DROP CONSTRAINT "attendance_event_member_uq"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendance" ADD CONSTRAINT "attendance_event_member_occurrence_uq" UNIQUE ("event_id", "member_id", "occurrence_date")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendance" DROP CONSTRAINT "attendance_event_member_occurrence_uq"`,
    );
    await queryRunner.query(`
      DELETE FROM "attendance" a
      USING "attendance" b
      WHERE a."event_id" = b."event_id"
        AND a."member_id" = b."member_id"
        AND a."id" <> b."id"
        AND a."checked_in_at" > b."checked_in_at"
    `);
    await queryRunner.query(
      `ALTER TABLE "attendance" ADD CONSTRAINT "attendance_event_member_uq" UNIQUE ("event_id", "member_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendance" DROP COLUMN "occurrence_date"`,
    );
  }
}
