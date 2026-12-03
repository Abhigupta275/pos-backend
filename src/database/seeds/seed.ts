import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import dataSource from '../data-source';
import { Merchant } from '../../modules/merchants/merchant.entity';
import { Store } from '../../modules/stores/store.entity';
import { User } from '../../modules/users/user.entity';
import { Product } from '../../modules/products/product.entity';
import { Inventory } from '../../modules/inventory/inventory.entity';
import { Role } from '../../common/enums/role.enum';

async function seed() {
  await dataSource.initialize();
  const qr = dataSource.createQueryRunner();
  await qr.connect();
  await qr.startTransaction();

  try {
    await qr.query('TRUNCATE idempotency_records, payments, sale_items, sales, inventory, products, users, stores, merchants RESTART IDENTITY CASCADE');

    const merchantRepo = qr.manager.getRepository(Merchant);
    const storeRepo = qr.manager.getRepository(Store);
    const userRepo = qr.manager.getRepository(User);
    const productRepo = qr.manager.getRepository(Product);
    const inventoryRepo = qr.manager.getRepository(Inventory);

    const merchantA = await merchantRepo.save(
      merchantRepo.create({ name: 'Merchant A', code: 'MERCHANT_A' }),
    );
    const merchantB = await merchantRepo.save(
      merchantRepo.create({ name: 'Merchant B', code: 'MERCHANT_B' }),
    );

    const store1 = await storeRepo.save(
      storeRepo.create({
        name: 'Store 1',
        code: 'S1',
        merchantId: merchantA.id,
      }),
    );
    const store2 = await storeRepo.save(
      storeRepo.create({
        name: 'Store 2',
        code: 'S2',
        merchantId: merchantA.id,
      }),
    );
    const store3 = await storeRepo.save(
      storeRepo.create({
        name: 'Store 3',
        code: 'S3',
        merchantId: merchantB.id,
      }),
    );

    const passwordHash = await bcrypt.hash('Password123!', 10);

    await userRepo.save([
      userRepo.create({
        name: 'Alice Admin',
        email: 'admin.a@example.com',
        passwordHash,
        role: Role.MERCHANT_ADMIN,
        merchantId: merchantA.id,
        storeId: null,
      }),
      userRepo.create({
        name: 'Sam Manager',
        email: 'manager.s1@example.com',
        passwordHash,
        role: Role.STORE_MANAGER,
        merchantId: merchantA.id,
        storeId: store1.id,
      }),
      userRepo.create({
        name: 'Casey Cashier',
        email: 'cashier.s1@example.com',
        passwordHash,
        role: Role.CASHIER,
        merchantId: merchantA.id,
        storeId: store1.id,
      }),
      userRepo.create({
        name: 'Dana Cashier',
        email: 'cashier.s2@example.com',
        passwordHash,
        role: Role.CASHIER,
        merchantId: merchantA.id,
        storeId: store2.id,
      }),
      userRepo.create({
        name: 'Bob Admin',
        email: 'admin.b@example.com',
        passwordHash,
        role: Role.MERCHANT_ADMIN,
        merchantId: merchantB.id,
        storeId: null,
      }),
      userRepo.create({
        name: 'Chris Cashier',
        email: 'cashier.s3@example.com',
        passwordHash,
        role: Role.CASHIER,
        merchantId: merchantB.id,
        storeId: store3.id,
      }),
    ]);

    async function addProduct(
      store: Store,
      name: string,
      sku: string,
      price: number,
      qty: number,
    ) {
      const product = await productRepo.save(
        productRepo.create({
          name,
          sku,
          description: `${name} description`,
          price: price.toFixed(2),
          storeId: store.id,
          merchantId: store.merchantId,
        }),
      );
      await inventoryRepo.save(
        inventoryRepo.create({
          productId: product.id,
          storeId: store.id,
          merchantId: store.merchantId,
          quantity: qty,
        }),
      );
      return product;
    }

    await addProduct(store1, 'Espresso Beans 1kg', 'COFFEE-1KG', 18.5, 25);
    await addProduct(store1, 'Paper Cups (50)', 'CUPS-50', 6.0, 40);
    await addProduct(store1, 'Oat Milk 1L', 'OAT-1L', 3.25, 15);

    await addProduct(store2, 'Espresso Beans 1kg', 'COFFEE-1KG', 19.0, 10);
    await addProduct(store2, 'Croissant', 'CROISSANT', 2.75, 30);

    await addProduct(store3, 'Green Tea Box', 'TEA-GREEN', 8.5, 20);
    await addProduct(store3, 'Honey Jar', 'HONEY-JAR', 7.0, 12);

    await qr.commitTransaction();

    console.log('Seed completed successfully');
    console.log('Sample logins (password: Password123!):');
    console.log('  admin.a@example.com     — Merchant A admin');
    console.log('  cashier.s1@example.com  — Store 1 cashier');
    console.log('  cashier.s3@example.com  — Store 3 cashier (Merchant B)');
  } catch (error) {
    await qr.rollbackTransaction();
    console.error('Seed failed', error);
    process.exitCode = 1;
  } finally {
    await qr.release();
    await dataSource.destroy();
  }
}

void seed();
