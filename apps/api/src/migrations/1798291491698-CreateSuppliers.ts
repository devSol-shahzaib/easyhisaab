import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSuppliers1798291491698 implements MigrationInterface {
  name = 'CreateSuppliers1798291491698';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "suppliers" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "name" citext NOT NULL, "phone" text, "email" text, "address" text, "notes" text, CONSTRAINT "PK_b70ac51766a9e3144f778cfe81e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b0d0350059126fa08fddc3c7a4" ON "suppliers"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "suppliers_name_unique" ON "suppliers"  ("tenant_id", "name") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" ADD CONSTRAINT "FK_b0d0350059126fa08fddc3c7a46" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP CONSTRAINT "FK_b0d0350059126fa08fddc3c7a46"`,
    );
    await queryRunner.query(`DROP INDEX "public"."suppliers_name_unique"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b0d0350059126fa08fddc3c7a4"`,
    );
    await queryRunner.query(`DROP TABLE "suppliers"`);
  }
}
