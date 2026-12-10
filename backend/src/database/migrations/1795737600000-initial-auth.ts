import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialAuth1795737600000 implements MigrationInterface {
  name = 'InitialAuth1795737600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "admin_users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "username" text NOT NULL,
        "password_hash" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "admin_users_username_uq" ON "admin_users" ("username")`,
    );

    await queryRunner.query(`
      CREATE TABLE "devices" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "token_hash" text NOT NULL,
        "token_last4" text NOT NULL,
        "token_issued_at" timestamptz NOT NULL,
        "token_validity_days" integer NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "devices_name_uq" ON "devices" ("name")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "devices_token_hash_uq" ON "devices" ("token_hash")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "devices"`);
    await queryRunner.query(`DROP TABLE "admin_users"`);
  }
}
