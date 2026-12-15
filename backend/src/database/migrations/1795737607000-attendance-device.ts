import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AttendanceDevice1795737607000 implements MigrationInterface {
  name = 'AttendanceDevice1795737607000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendance" ADD COLUMN "device_id" uuid REFERENCES "devices"("id") ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "attendance_device_idx" ON "attendance" ("device_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "attendance_device_idx"`);
    await queryRunner.query(`ALTER TABLE "attendance" DROP COLUMN "device_id"`);
  }
}
