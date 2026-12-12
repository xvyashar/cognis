import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Members1795737601000 implements MigrationInterface {
  name = 'Members1795737601000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "members" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "full_name" text NOT NULL,
        "identifier" text,
        "email" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "members_identifier_uq" ON "members" ("identifier")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "members_email_uq" ON "members" ("email")`,
    );
    await queryRunner.query(
      `CREATE INDEX "members_created_at_idx" ON "members" ("created_at" DESC)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "members"`);
  }
}
