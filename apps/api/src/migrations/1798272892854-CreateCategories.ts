import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCategories1798272892854 implements MigrationInterface {
  name = 'CreateCategories1798272892854';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Case-insensitive text. Ships with Postgres and needs no superuser.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS citext`);
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "name" citext NOT NULL, CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5d4fe23b360b1b9e16a3f41727" ON "categories"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "categories_name_unique" ON "categories"  ("tenant_id", "name") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "FK_5d4fe23b360b1b9e16a3f41727f" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "categories" DROP CONSTRAINT "FK_5d4fe23b360b1b9e16a3f41727f"`,
    );
    await queryRunner.query(`DROP INDEX "public"."categories_name_unique"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5d4fe23b360b1b9e16a3f41727"`,
    );
    await queryRunner.query(`DROP TABLE "categories"`);
    // citext stays: another table or tool may use it by now.
  }
}
