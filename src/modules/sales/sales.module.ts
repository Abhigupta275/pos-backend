import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Inventory } from '../inventory/inventory.entity';
import { PaymentsModule } from '../payments/payments.module';
import { Product } from '../products/product.entity';
import { Store } from '../stores/store.entity';
import { IdempotencyRecord } from './idempotency-record.entity';
import { SaleItem } from './sale-item.entity';
import { Sale } from './sale.entity';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Sale,
      SaleItem,
      IdempotencyRecord,
      Product,
      Inventory,
      Store,
    ]),
    PaymentsModule,
  ],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
