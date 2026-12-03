import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1733200000000 implements MigrationInterface {
  name = 'InitSchema1733200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TYPE "users_role_enum" AS ENUM ('MERCHANT_ADMIN', 'STORE_MANAGER', 'CASHIER')
    `);
    await queryRunner.query(`
      CREATE TYPE "sales_status_enum" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'CANCELLED')
    `);
    await queryRunner.query(`
      CREATE TYPE "payments_status_enum" AS ENUM ('PENDING', 'SUCCESS', 'FAILED')
    `);

    await queryRunner.query(`
      CREATE TABLE "merchants" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" varchar(150) NOT NULL,
        "code" varchar(150) NOT NULL UNIQUE,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "stores" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" varchar(150) NOT NULL,
        "code" varchar(50) NOT NULL,
        "merchantId" uuid NOT NULL REFERENCES "merchants"("id") ON DELETE CASCADE,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_stores_merchantId" ON "stores" ("merchantId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_stores_merchant_code" ON "stores" ("merchantId", "code")`,
    );

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" varchar(120) NOT NULL,
        "email" varchar(180) NOT NULL UNIQUE,
        "passwordHash" varchar(255) NOT NULL,
        "role" "users_role_enum" NOT NULL,
        "merchantId" uuid NOT NULL REFERENCES "merchants"("id") ON DELETE CASCADE,
        "storeId" uuid NULL REFERENCES "stores"("id") ON DELETE SET NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_users_merchantId" ON "users" ("merchantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_users_storeId" ON "users" ("storeId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "products" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" varchar(150) NOT NULL,
        "sku" varchar(64) NOT NULL,
        "description" text NULL,
        "price" numeric(12,2) NOT NULL,
        "storeId" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
        "merchantId" uuid NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_products_storeId" ON "products" ("storeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_products_merchantId" ON "products" ("merchantId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_products_store_sku" ON "products" ("storeId", "sku")`,
    );

    await queryRunner.query(`
      CREATE TABLE "inventory" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "productId" uuid NOT NULL UNIQUE REFERENCES "products"("id") ON DELETE CASCADE,
        "storeId" uuid NOT NULL,
        "merchantId" uuid NOT NULL,
        "quantity" int NOT NULL DEFAULT 0,
        "version" int NOT NULL DEFAULT 1,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_inventory_quantity_nonneg" CHECK ("quantity" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_inventory_storeId" ON "inventory" ("storeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_inventory_merchantId" ON "inventory" ("merchantId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "sales" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "storeId" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
        "merchantId" uuid NOT NULL,
        "cashierId" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "totalAmount" numeric(12,2) NOT NULL DEFAULT 0,
        "status" "sales_status_enum" NOT NULL DEFAULT 'PENDING',
        "idempotencyKey" varchar(128) NULL UNIQUE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_sales_storeId" ON "sales" ("storeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_sales_merchantId" ON "sales" ("merchantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_sales_store_created" ON "sales" ("storeId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_sales_merchant_created" ON "sales" ("merchantId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE "sale_items" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "saleId" uuid NOT NULL REFERENCES "sales"("id") ON DELETE CASCADE,
        "productId" uuid NOT NULL REFERENCES "products"("id") ON DELETE RESTRICT,
        "productName" varchar(150) NOT NULL,
        "productSku" varchar(64) NOT NULL,
        "unitPrice" numeric(12,2) NOT NULL,
        "quantity" int NOT NULL,
        "lineTotal" numeric(12,2) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_sale_items_saleId" ON "sale_items" ("saleId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "payments" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "saleId" uuid NOT NULL UNIQUE REFERENCES "sales"("id") ON DELETE CASCADE,
        "merchantId" uuid NOT NULL,
        "storeId" uuid NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "status" "payments_status_enum" NOT NULL DEFAULT 'PENDING',
        "provider" varchar(50) NOT NULL DEFAULT 'mock',
        "providerReference" varchar(120) NULL,
        "failureReason" text NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_merchantId" ON "payments" ("merchantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_storeId" ON "payments" ("storeId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "idempotency_records" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "key" varchar(128) NOT NULL,
        "storeId" uuid NOT NULL,
        "merchantId" uuid NOT NULL,
        "saleId" uuid NULL,
        "responseStatusCode" int NOT NULL,
        "responseBody" jsonb NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_idempotency_storeId" ON "idempotency_records" ("storeId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_idempotency_key_store" ON "idempotency_records" ("key", "storeId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "idempotency_records"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sale_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sales"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "inventory"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "products"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stores"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "merchants"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payments_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "sales_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_role_enum"`);
  }
}
