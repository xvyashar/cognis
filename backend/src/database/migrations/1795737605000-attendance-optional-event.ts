import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AttendanceOptionalEvent1795737605000 implements MigrationInterface {
  name = 'AttendanceOptionalEvent1795737605000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendance" ALTER COLUMN "event_id" DROP NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "attendance" WHERE "event_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendance" ALTER COLUMN "event_id" SET NOT NULL`,
    );
  }
}
