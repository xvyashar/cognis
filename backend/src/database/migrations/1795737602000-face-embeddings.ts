import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FaceEmbeddings1795737602000 implements MigrationInterface {
  name = 'FaceEmbeddings1795737602000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "vector"`);
    await queryRunner.query(`
      CREATE TABLE "face_embeddings" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE CASCADE,
        "embedding" vector(128) NOT NULL,
        "model" text NOT NULL,
        "quality" real,
        "source" text NOT NULL DEFAULT 'upload',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "face_embeddings_member_uq" ON "face_embeddings" ("member_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "face_embeddings_embedding_idx" ON "face_embeddings" USING hnsw ("embedding" vector_cosine_ops)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "face_embeddings"`);
  }
}
