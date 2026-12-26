import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIdempotencyKeys1798289545879 implements MigrationInterface {
  name = 'CreateIdempotencyKeys1798289545879';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "idempotency_keys" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "key_hash" text NOT NULL, "fingerprint" text NOT NULL, "owner" text, "response" json, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "UQ_8e2f1786ab85509bef7f08d9d1f" UNIQUE ("key_hash"), CONSTRAINT "PK_8ad20779ad0411107a56e53d0f6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e5fc0731b6752a8e9194fa265e" ON "idempotency_keys"  ("expires_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e5fc0731b6752a8e9194fa265e"`,
    );
    await queryRunner.query(`DROP TABLE "idempotency_keys"`);
  }
}
