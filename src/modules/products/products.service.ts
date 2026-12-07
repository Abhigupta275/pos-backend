import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import {
  assertSameMerchant,
  assertStoreAccess,
  resolveStoreId,
} from '../../common/utils/tenant.util';
import { Inventory } from '../inventory/inventory.entity';
import { RedisService } from '../redis/redis.service';
import { Store } from '../stores/store.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product } from './product.entity';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    @InjectRepository(Store)
    private readonly storesRepo: Repository<Store>,
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
  ) {}

  async create(user: AuthUser, dto: CreateProductDto) {
    const storeId = resolveStoreId(user, dto.storeId);
    const store = await this.storesRepo.findOne({ where: { id: storeId } });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    assertSameMerchant(user, store.merchantId);

    const existing = await this.productsRepo.findOne({
      where: { storeId, sku: dto.sku },
    });
    if (existing) {
      throw new ConflictException('SKU already exists in this store');
    }

    const product = await this.dataSource.transaction(async (manager) => {
      const created = manager.create(Product, {
        name: dto.name,
        sku: dto.sku,
        description: dto.description ?? null,
        price: dto.price.toFixed(2),
        storeId,
        merchantId: store.merchantId,
        isActive: true,
      });
      const saved = await manager.save(created);

      const inventory = manager.create(Inventory, {
        productId: saved.id,
        storeId,
        merchantId: store.merchantId,
        quantity: dto.initialQuantity,
      });
      await manager.save(inventory);

      return saved;
    });

    await this.redis.del(this.redis.productsByStoreKey(storeId));
    return this.findOne(user, product.id);
  }

  async findAllByStore(user: AuthUser, storeIdQuery?: string) {
    const storeId = resolveStoreId(user, storeIdQuery);
    await this.ensureStoreBelongsToUser(user, storeId);

    const cacheKey = this.redis.productsByStoreKey(storeId);
    const cached = await this.redis.get<Product[]>(cacheKey);
    if (cached) {
      return { data: cached, cached: true };
    }

    const products = await this.productsRepo.find({
      where: { storeId, isActive: true },
      relations: ['inventory'],
      order: { name: 'ASC' },
    });

    await this.redis.set(cacheKey, products);
    return { data: products, cached: false };
  }

  async findOne(user: AuthUser, productId: string) {
    const product = await this.productsRepo.findOne({
      where: { id: productId },
      relations: ['inventory'],
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    assertSameMerchant(user, product.merchantId);
    assertStoreAccess(user, product.storeId);

    return product;
  }

  async update(user: AuthUser, productId: string, dto: UpdateProductDto) {
    const product = await this.findOne(user, productId);

    if (dto.name !== undefined) product.name = dto.name;
    if (dto.description !== undefined) product.description = dto.description;
    if (dto.price !== undefined) product.price = dto.price.toFixed(2);
    if (dto.isActive !== undefined) product.isActive = dto.isActive;

    const saved = await this.productsRepo.save(product);
    await this.redis.del(this.redis.productsByStoreKey(product.storeId));
    return saved;
  }

  async softDelete(user: AuthUser, productId: string) {
    const product = await this.findOne(user, productId);

    await this.productsRepo.softDelete(product.id);
    await this.redis.del(this.redis.productsByStoreKey(product.storeId));
    return { id: product.id, deleted: true };
  }

  private async ensureStoreBelongsToUser(user: AuthUser, storeId: string) {
    const store = await this.storesRepo.findOne({ where: { id: storeId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    if (store.merchantId !== user.merchantId) {
      throw new ForbiddenException('Cross-tenant access is not allowed');
    }
    assertStoreAccess(user, storeId);
  }
}
