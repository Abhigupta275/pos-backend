import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { PaymentStatus } from '../../common/enums/payment-status.enum';
import { SaleStatus } from '../../common/enums/sale-status.enum';
import {
  assertSameMerchant,
  assertStoreAccess,
  resolveStoreId,
} from '../../common/utils/tenant.util';
import { Inventory } from '../inventory/inventory.entity';
import { Payment } from '../payments/payment.entity';
import {
  PAYMENT_PROVIDER,
  PaymentProvider,
} from '../payments/payment-provider.interface';
import { Product } from '../products/product.entity';
import { RedisService } from '../redis/redis.service';
import { Store } from '../stores/store.entity';
import { CreateSaleDto } from './dto/create-sale.dto';
import { IdempotencyRecord } from './idempotency-record.entity';
import { SaleItem } from './sale-item.entity';
import { Sale } from './sale.entity';

export interface SaleResult {
  id: string;
  status: SaleStatus;
  totalAmount: string;
  storeId?: string;
  merchantId?: string;
  payment: {
    status: PaymentStatus;
    providerReference: string | null;
    failureReason?: string | null;
  };
  items: Array<{
    productId: string;
    productSku: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  idempotentReplay: boolean;
  paymentFailed?: boolean;
}

@Injectable()
export class SalesService {
  constructor(
    @InjectRepository(Sale) private readonly salesRepo: Repository<Sale>,
    @InjectRepository(Store) private readonly storesRepo: Repository<Store>,
    @InjectRepository(IdempotencyRecord)
    private readonly idempotencyRepo: Repository<IdempotencyRecord>,
    private readonly dataSource: DataSource,
    @Inject(PAYMENT_PROVIDER)
    private readonly paymentProvider: PaymentProvider,
    private readonly redis: RedisService,
  ) {}

  async createSale(
    user: AuthUser,
    dto: CreateSaleDto,
    idempotencyKey?: string,
  ): Promise<SaleResult> {
    if (!idempotencyKey) {
      throw new BadRequestException(
        'Idempotency-Key header is required for sale creation',
      );
    }

    const storeId = resolveStoreId(user, dto.storeId);
    const store = await this.storesRepo.findOne({ where: { id: storeId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    assertSameMerchant(user, store.merchantId);
    assertStoreAccess(user, storeId);

    const existing = await this.idempotencyRepo.findOne({
      where: { key: idempotencyKey, storeId },
    });
    if (existing) {
      return {
        ...(existing.responseBody as unknown as SaleResult),
        idempotentReplay: true,
      };
    }

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        return this.executeSaleTransaction(
          manager,
          user,
          store,
          dto,
          idempotencyKey,
        );
      });

      if (result.status === SaleStatus.COMPLETED) {
        await this.redis.del(this.redis.productsByStoreKey(storeId));
      }

      return result;
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const replay = await this.idempotencyRepo.findOne({
          where: { key: idempotencyKey, storeId },
        });
        if (replay) {
          return {
            ...(replay.responseBody as unknown as SaleResult),
            idempotentReplay: true,
          };
        }
        throw new ConflictException(
          'Duplicate sale request detected; please retry with a new Idempotency-Key if needed',
        );
      }
      throw error;
    }
  }

  /**
   * Transaction + concurrency strategy:
   * - Lock inventory with SELECT ... FOR UPDATE so concurrent POS requests serialize.
   * - Validate stock against locked rows, price from DB, charge payment, then mutate stock.
   * - Payment failure commits a FAILED sale/payment with inventory unchanged.
   * - Idempotency record is written in the same transaction (unique on key+storeId).
   */
  private async executeSaleTransaction(
    manager: EntityManager,
    user: AuthUser,
    store: Store,
    dto: CreateSaleDto,
    idempotencyKey: string,
  ): Promise<SaleResult> {
    const productIds = dto.items.map((i) => i.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('Duplicate products in sale items');
    }

    const products = await manager.find(Product, {
      where: {
        id: In(productIds),
        storeId: store.id,
        merchantId: store.merchantId,
        isActive: true,
      },
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException(
        'One or more products are invalid for this store',
      );
    }

    const productMap = new Map(products.map((p) => [p.id, p]));

    const inventories = await manager
      .getRepository(Inventory)
      .createQueryBuilder('inventory')
      .setLock('pessimistic_write')
      .where('inventory.productId IN (:...productIds)', { productIds })
      .andWhere('inventory.storeId = :storeId', { storeId: store.id })
      .getMany();

    if (inventories.length !== productIds.length) {
      throw new BadRequestException(
        'Inventory missing for one or more products',
      );
    }

    const inventoryMap = new Map(inventories.map((i) => [i.productId, i]));

    let totalAmount = 0;
    const lineItems: Array<{
      product: Product;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
    }> = [];

    for (const item of dto.items) {
      const product = productMap.get(item.productId)!;
      const inventory = inventoryMap.get(item.productId)!;

      if (inventory.quantity < item.quantity) {
        throw new BadRequestException(
          `Insufficient inventory for SKU ${product.sku}. Available: ${inventory.quantity}, requested: ${item.quantity}`,
        );
      }

      const unitPrice = Number(product.price);
      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      totalAmount = Number((totalAmount + lineTotal).toFixed(2));
      lineItems.push({ product, quantity: item.quantity, unitPrice, lineTotal });
    }

    const sale = manager.create(Sale, {
      storeId: store.id,
      merchantId: store.merchantId,
      cashierId: user.id,
      totalAmount: totalAmount.toFixed(2),
      status: SaleStatus.PENDING,
      idempotencyKey,
    });
    const savedSale = await manager.save(sale);

    const saleItems = lineItems.map((line) =>
      manager.create(SaleItem, {
        saleId: savedSale.id,
        productId: line.product.id,
        productName: line.product.name,
        productSku: line.product.sku,
        unitPrice: line.unitPrice.toFixed(2),
        quantity: line.quantity,
        lineTotal: line.lineTotal.toFixed(2),
      }),
    );
    await manager.save(saleItems);

    const charge = await this.paymentProvider.charge({
      amount: totalAmount,
      currency: 'USD',
      merchantId: store.merchantId,
      storeId: store.id,
      reference: savedSale.id,
      simulate: dto.paymentOutcome,
    });

    const payment = manager.create(Payment, {
      saleId: savedSale.id,
      merchantId: store.merchantId,
      storeId: store.id,
      amount: totalAmount.toFixed(2),
      provider: 'mock',
      providerReference: charge.providerReference,
      status: charge.success ? PaymentStatus.SUCCESS : PaymentStatus.FAILED,
      failureReason: charge.failureReason ?? null,
    });
    await manager.save(payment);

    const itemPayload = saleItems.map((i) => ({
      productId: i.productId,
      productSku: i.productSku,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
    }));

    if (!charge.success) {
      savedSale.status = SaleStatus.FAILED;
      await manager.save(savedSale);

      const failedBody: SaleResult = {
        id: savedSale.id,
        status: savedSale.status,
        totalAmount: savedSale.totalAmount,
        storeId: savedSale.storeId,
        merchantId: savedSale.merchantId,
        payment: {
          status: payment.status,
          providerReference: payment.providerReference,
          failureReason: payment.failureReason,
        },
        items: itemPayload,
        idempotentReplay: false,
        paymentFailed: true,
      };

      await manager.save(
        manager.create(IdempotencyRecord, {
          key: idempotencyKey,
          storeId: store.id,
          merchantId: store.merchantId,
          saleId: savedSale.id,
          responseStatusCode: 402,
          responseBody: failedBody as unknown as Record<string, unknown>,
        }),
      );

      return failedBody;
    }

    for (const line of lineItems) {
      const inventory = inventoryMap.get(line.product.id)!;
      inventory.quantity -= line.quantity;
      await manager.save(inventory);
    }

    savedSale.status = SaleStatus.COMPLETED;
    await manager.save(savedSale);

    const successBody: SaleResult = {
      id: savedSale.id,
      status: savedSale.status,
      totalAmount: savedSale.totalAmount,
      storeId: savedSale.storeId,
      merchantId: savedSale.merchantId,
      payment: {
        status: payment.status,
        providerReference: payment.providerReference,
      },
      items: itemPayload,
      idempotentReplay: false,
    };

    await manager.save(
      manager.create(IdempotencyRecord, {
        key: idempotencyKey,
        storeId: store.id,
        merchantId: store.merchantId,
        saleId: savedSale.id,
        responseStatusCode: 201,
        responseBody: successBody as unknown as Record<string, unknown>,
      }),
    );

    return successBody;
  }

  async findAll(user: AuthUser, storeIdQuery?: string) {
    const where: { merchantId: string; storeId?: string } = {
      merchantId: user.merchantId,
    };

    if (storeIdQuery || user.storeId) {
      const storeId = resolveStoreId(user, storeIdQuery);
      assertStoreAccess(user, storeId);
      where.storeId = storeId;
    }

    return this.salesRepo.find({
      where,
      relations: ['items', 'payment'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(user: AuthUser, saleId: string) {
    const sale = await this.salesRepo.findOne({
      where: { id: saleId },
      relations: ['items', 'payment'],
    });

    if (!sale) {
      throw new NotFoundException('Sale not found');
    }

    if (sale.merchantId !== user.merchantId) {
      throw new ForbiddenException('Cross-tenant access is not allowed');
    }
    assertStoreAccess(user, sale.storeId);

    return sale;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
