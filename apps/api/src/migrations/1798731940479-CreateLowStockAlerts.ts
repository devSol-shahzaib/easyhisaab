import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLowStockAlerts1798731940479 implements MigrationInterface {
  name = 'CreateLowStockAlerts1798731940479';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "low_stock_alerts" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "product_id" uuid NOT NULL, "stock" numeric(14,3) NOT NULL, "reorder_level" numeric(14,3) NOT NULL, "closed_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_486ae945a7bcd68f1bad3e347cf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_acdc8b00423025fbcc6461354b" ON "low_stock_alerts"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "low_stock_alerts_open_unique" ON "low_stock_alerts"  ("tenant_id", "product_id") WHERE closed_at IS NULL AND deleted_at IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b31ef80998715c2ed37f23bb8a" ON "low_stock_alerts"  ("tenant_id", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "low_stock_alerts" ADD CONSTRAINT "FK_acdc8b00423025fbcc6461354be" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "low_stock_alerts" ADD CONSTRAINT "FK_ac04b50a1f2f1ee989ee9621c36" FOREIGN KEY ("product_id", "tenant_id") REFERENCES "products"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "low_stock_alerts" DROP CONSTRAINT "FK_ac04b50a1f2f1ee989ee9621c36"`,
    );
    await queryRunner.query(
      `ALTER TABLE "low_stock_alerts" DROP CONSTRAINT "FK_acdc8b00423025fbcc6461354be"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b31ef80998715c2ed37f23bb8a"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."low_stock_alerts_open_unique"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_acdc8b00423025fbcc6461354b"`,
    );
    await queryRunner.query(`DROP TABLE "low_stock_alerts"`);
  }
}
