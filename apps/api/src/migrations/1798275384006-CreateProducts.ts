import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProducts1798275384006 implements MigrationInterface {
  name = 'CreateProducts1798275384006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."product_unit" AS ENUM('piece', 'box', 'pack', 'kg', 'g', 'litre', 'ml', 'metre')`,
    );
    await queryRunner.query(
      `CREATE TABLE "products" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "name" citext NOT NULL, "sku" citext NOT NULL, "barcode" text, "unit" "public"."product_unit" NOT NULL, "cost_price" bigint NOT NULL, "sale_price" bigint NOT NULL, "reorder_level" numeric(14,3) NOT NULL, "category_id" uuid, CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9c365ebf78f0e8a6d9e4827ea7" ON "products"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_860485c46a817f4b075a7a3265" ON "products"  ("tenant_id", "category_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4a7b32862dc5daae7f8ddca0df" ON "products"  ("tenant_id", "name", "id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "products_barcode_unique" ON "products"  ("tenant_id", "barcode") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "products_sku_unique" ON "products"  ("tenant_id", "sku") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "UQ_3daaffcf03b596d60f8d48190ce" UNIQUE ("tenant_id", "id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "FK_9c365ebf78f0e8a6d9e4827ea70" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "FK_860485c46a817f4b075a7a3265b" FOREIGN KEY ("category_id", "tenant_id") REFERENCES "categories"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "FK_860485c46a817f4b075a7a3265b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "FK_9c365ebf78f0e8a6d9e4827ea70"`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" DROP CONSTRAINT "UQ_3daaffcf03b596d60f8d48190ce"`,
    );
    await queryRunner.query(`DROP INDEX "public"."products_sku_unique"`);
    await queryRunner.query(`DROP INDEX "public"."products_barcode_unique"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4a7b32862dc5daae7f8ddca0df"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_860485c46a817f4b075a7a3265"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9c365ebf78f0e8a6d9e4827ea7"`,
    );
    await queryRunner.query(`DROP TABLE "products"`);
    await queryRunner.query(`DROP TYPE "public"."product_unit"`);
  }
}
