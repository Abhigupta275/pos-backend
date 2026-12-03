import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Merchant } from '../modules/merchants/merchant.entity';
import { Store } from '../modules/stores/store.entity';
import { User } from '../modules/users/user.entity';
import { Product } from '../modules/products/product.entity';
import { Inventory } from '../modules/inventory/inventory.entity';
import { Sale } from '../modules/sales/sale.entity';
import { SaleItem } from '../modules/sales/sale-item.entity';
import { Payment } from '../modules/payments/payment.entity';
import { IdempotencyRecord } from '../modules/sales/idempotency-record.entity';

export const typeOrmEntities = [
  Merchant,
  Store,
  User,
  Product,
  Inventory,
  Sale,
  SaleItem,
  Payment,
  IdempotencyRecord,
];

export const buildTypeOrmOptions = (
  config: ConfigService,
): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: config.get<string>('DB_HOST', '127.0.0.1'),
  port: config.get<number>('DB_PORT', 5435),
  username: config.get<string>('DB_USER', 'pos'),
  password: config.get<string>('DB_PASSWORD', 'pos'),
  database: config.get<string>('DB_NAME', 'pos'),
  entities: typeOrmEntities,
  migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
  synchronize: config.get<string>('DB_SYNC', 'false') === 'true',
  logging: config.get<string>('DB_LOGGING', 'false') === 'true',
});
