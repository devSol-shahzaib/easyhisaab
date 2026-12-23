import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvites1798020580504 implements MigrationInterface {
  name = 'CreateInvites1798020580504';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "invites" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "email" text NOT NULL, "role" "public"."user_role" NOT NULL, "token_hash" text NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "accepted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_0843131f4ae91435709527a4f18" UNIQUE ("token_hash"), CONSTRAINT "PK_aa52e96b44a714372f4dd31a0af" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a3ad8c552d7c4c5320758376c1" ON "invites"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "invites_pending_unique" ON "invites"  ("tenant_id", "email") WHERE accepted_at IS NULL AND deleted_at IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "invites" ADD CONSTRAINT "FK_a3ad8c552d7c4c5320758376c1b" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invites" DROP CONSTRAINT "FK_a3ad8c552d7c4c5320758376c1b"`,
    );
    await queryRunner.query(`DROP INDEX "public"."invites_pending_unique"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a3ad8c552d7c4c5320758376c1"`,
    );
    await queryRunner.query(`DROP TABLE "invites"`);
  }
}
