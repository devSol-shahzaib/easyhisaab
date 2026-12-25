import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLogs1798184012690 implements MigrationInterface {
  name = 'CreateAuditLogs1798184012690';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."audit_action" AS ENUM('created', 'updated', 'deleted')`,
    );
    await queryRunner.query(
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "user_id" uuid, "action" "public"."audit_action" NOT NULL, "entity" text NOT NULL, "entity_id" uuid NOT NULL, "changes" jsonb NOT NULL, "request_id" text, CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6f18d459490bb48923b1f40bdb" ON "audit_logs"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5ae051b49780c2ec8ac947872c" ON "audit_logs"  ("tenant_id", "entity_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_515d3bcf12a3d6d864d8116137" ON "audit_logs"  ("tenant_id", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_96bb2f14a3cd3f8e046898b08b4" UNIQUE ("tenant_id", "id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_6f18d459490bb48923b1f40bdb7" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_200e5746777e616b84e6c7ad639" FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_200e5746777e616b84e6c7ad639"`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_6f18d459490bb48923b1f40bdb7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "UQ_96bb2f14a3cd3f8e046898b08b4"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_515d3bcf12a3d6d864d8116137"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5ae051b49780c2ec8ac947872c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6f18d459490bb48923b1f40bdb"`,
    );
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP TYPE "public"."audit_action"`);
  }
}
