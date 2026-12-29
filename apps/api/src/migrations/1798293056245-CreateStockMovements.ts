import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStockMovements1798293056245 implements MigrationInterface {
  name = 'CreateStockMovements1798293056245';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."movement_type" AS ENUM('purchase', 'sale', 'customer_return', 'supplier_return', 'adjustment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "stock_movements" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "batch_id" uuid NOT NULL, "type" "public"."movement_type" NOT NULL, "product_id" uuid NOT NULL, "quantity" numeric(14,3) NOT NULL, "unit_price" bigint, "supplier_id" uuid, "note" text, "user_id" uuid, CONSTRAINT "PK_57a26b190618550d8e65fb860e7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_30dd9acc22dcb6ae51d7d34f16" ON "stock_movements"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b935bc2fcaf7f7715971a2021c" ON "stock_movements"  ("tenant_id", "supplier_id", "id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_118426efbff91fa557fff19d3c" ON "stock_movements"  ("tenant_id", "product_id", "id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dedf4458df99c6254bc6a4c9ad" ON "stock_movements"  ("tenant_id", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "UQ_680d9a922cfdbc35b488d813438" UNIQUE ("tenant_id", "id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" ADD CONSTRAINT "UQ_3198a5a86f57a8140d58f74c826" UNIQUE ("tenant_id", "id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD CONSTRAINT "FK_30dd9acc22dcb6ae51d7d34f16d" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD CONSTRAINT "FK_c37ac3ccd4233a075517e77811f" FOREIGN KEY ("product_id", "tenant_id") REFERENCES "products"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD CONSTRAINT "FK_efc359cb8bf3481517a48b7bfa3" FOREIGN KEY ("supplier_id", "tenant_id") REFERENCES "suppliers"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD CONSTRAINT "FK_7807642dd1cd0553faea181b484" FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP CONSTRAINT "FK_7807642dd1cd0553faea181b484"`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP CONSTRAINT "FK_efc359cb8bf3481517a48b7bfa3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP CONSTRAINT "FK_c37ac3ccd4233a075517e77811f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP CONSTRAINT "FK_30dd9acc22dcb6ae51d7d34f16d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP CONSTRAINT "UQ_3198a5a86f57a8140d58f74c826"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "UQ_680d9a922cfdbc35b488d813438"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_dedf4458df99c6254bc6a4c9ad"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_118426efbff91fa557fff19d3c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b935bc2fcaf7f7715971a2021c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_30dd9acc22dcb6ae51d7d34f16"`,
    );
    await queryRunner.query(`DROP TABLE "stock_movements"`);
    await queryRunner.query(`DROP TYPE "public"."movement_type"`);
  }
}
