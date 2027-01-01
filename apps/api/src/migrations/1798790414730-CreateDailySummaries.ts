import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDailySummaries1798790414730 implements MigrationInterface {
  name = 'CreateDailySummaries1798790414730';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "daily_summaries" ("id" uuid NOT NULL DEFAULT uuidv7(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "day" date NOT NULL, "sales_count" integer NOT NULL, "sales_value" bigint NOT NULL, "purchases_value" bigint NOT NULL, "stock_value" bigint NOT NULL, "low_stock_products" integer NOT NULL, CONSTRAINT "PK_2d7ed4d1fd3c764c045b6945c4a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e6557cb8d3f6b378f9a927731f" ON "daily_summaries"  ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_8bd1060ca9572cb9af66df74c8" ON "daily_summaries"  ("tenant_id", "day") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_68ceff757b3291a653789cc5a8" ON "daily_summaries"  ("tenant_id", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "daily_summaries" ADD CONSTRAINT "FK_e6557cb8d3f6b378f9a927731fb" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "daily_summaries" DROP CONSTRAINT "FK_e6557cb8d3f6b378f9a927731fb"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_68ceff757b3291a653789cc5a8"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8bd1060ca9572cb9af66df74c8"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e6557cb8d3f6b378f9a927731f"`,
    );
    await queryRunner.query(`DROP TABLE "daily_summaries"`);
  }
}
