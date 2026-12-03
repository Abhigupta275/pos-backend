import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { Role } from '../src/common/enums/role.enum';
import { Merchant } from '../src/modules/merchants/merchant.entity';
import { Store } from '../src/modules/stores/store.entity';
import { User } from '../src/modules/users/user.entity';
import { Product } from '../src/modules/products/product.entity';
import { Inventory } from '../src/modules/inventory/inventory.entity';
import { Sale } from '../src/modules/sales/sale.entity';

describe('POS sales business scenarios (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  let merchantA: Merchant;
  let merchantB: Merchant;
  let storeA: Store;
  let storeB: Store;
  let productA: Product;
  let productB: Product;
  let cashierAToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await dataSource.query(
      'TRUNCATE idempotency_records, payments, sale_items, sales, inventory, products, users, stores, merchants RESTART IDENTITY CASCADE',
    );

    const merchants = dataSource.getRepository(Merchant);
    const stores = dataSource.getRepository(Store);
    const users = dataSource.getRepository(User);
    const products = dataSource.getRepository(Product);
    const inventory = dataSource.getRepository(Inventory);

    merchantA = await merchants.save(
      merchants.create({ name: 'Merchant A', code: `A_${randomUUID().slice(0, 8)}` }),
    );
    merchantB = await merchants.save(
      merchants.create({ name: 'Merchant B', code: `B_${randomUUID().slice(0, 8)}` }),
    );

    storeA = await stores.save(
      stores.create({
        name: 'Store A1',
        code: 'A1',
        merchantId: merchantA.id,
      }),
    );
    storeB = await stores.save(
      stores.create({
        name: 'Store B1',
        code: 'B1',
        merchantId: merchantB.id,
      }),
    );

    const passwordHash = await bcrypt.hash('Password123!', 10);

    await users.save([
      users.create({
        name: 'Cashier A',
        email: 'cashier.a@test.com',
        passwordHash,
        role: Role.CASHIER,
        merchantId: merchantA.id,
        storeId: storeA.id,
      }),
      users.create({
        name: 'Cashier B',
        email: 'cashier.b@test.com',
        passwordHash,
        role: Role.CASHIER,
        merchantId: merchantB.id,
        storeId: storeB.id,
      }),
    ]);

    productA = await products.save(
      products.create({
        name: 'Widget A',
        sku: 'W-A',
        price: '10.00',
        storeId: storeA.id,
        merchantId: merchantA.id,
      }),
    );
    await inventory.save(
      inventory.create({
        productId: productA.id,
        storeId: storeA.id,
        merchantId: merchantA.id,
        quantity: 5,
      }),
    );

    productB = await products.save(
      products.create({
        name: 'Widget B',
        sku: 'W-B',
        price: '12.00',
        storeId: storeB.id,
        merchantId: merchantB.id,
      }),
    );
    await inventory.save(
      inventory.create({
        productId: productB.id,
        storeId: storeB.id,
        merchantId: merchantB.id,
        quantity: 8,
      }),
    );

    const loginA = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'cashier.a@test.com', password: 'Password123!' })
      .expect(200);
    cashierAToken = loginA.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a successful sale and decrements inventory', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        storeId: storeA.id,
        items: [{ productId: productA.id, quantity: 2 }],
        paymentOutcome: 'SUCCESS',
      })
      .expect(201);

    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.totalAmount).toBe('20.00');
    expect(res.body.payment.status).toBe('SUCCESS');

    const inv = await dataSource.getRepository(Inventory).findOneByOrFail({
      productId: productA.id,
    });
    expect(inv.quantity).toBe(3);
  });

  it('records a failed sale without changing inventory', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        storeId: storeA.id,
        items: [{ productId: productA.id, quantity: 1 }],
        paymentOutcome: 'FAILED',
      })
      .expect(402);

    expect(res.body.status).toBe('FAILED');
    expect(res.body.payment.status).toBe('FAILED');

    const inv = await dataSource.getRepository(Inventory).findOneByOrFail({
      productId: productA.id,
    });
    expect(inv.quantity).toBe(5);

    const salesCount = await dataSource.getRepository(Sale).count({
      where: { storeId: storeA.id },
    });
    expect(salesCount).toBe(1);
  });

  it('rejects sale when inventory is insufficient', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        storeId: storeA.id,
        items: [{ productId: productA.id, quantity: 10 }],
        paymentOutcome: 'SUCCESS',
      })
      .expect(400);

    expect(res.body.message).toMatch(/Insufficient inventory/i);

    const inv = await dataSource.getRepository(Inventory).findOneByOrFail({
      productId: productA.id,
    });
    expect(inv.quantity).toBe(5);
  });

  it('rejects cross-tenant product access', async () => {
    await request(app.getHttpServer())
      .get(`/api/products/${productB.id}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        storeId: storeA.id,
        items: [{ productId: productB.id, quantity: 1 }],
        paymentOutcome: 'SUCCESS',
      })
      .expect(400);
  });

  it('does not create a second sale for a duplicate Idempotency-Key', async () => {
    const key = randomUUID();
    const payload = {
      storeId: storeA.id,
      items: [{ productId: productA.id, quantity: 1 }],
      paymentOutcome: 'SUCCESS' as const,
    };

    const first = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);

    const second = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierAToken}`)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(200);

    expect(second.body.id).toBe(first.body.id);
    expect(second.body.idempotentReplay).toBe(true);

    const salesCount = await dataSource.getRepository(Sale).count({
      where: { storeId: storeA.id },
    });
    expect(salesCount).toBe(1);

    const inv = await dataSource.getRepository(Inventory).findOneByOrFail({
      productId: productA.id,
    });
    expect(inv.quantity).toBe(4);
  });
});
