import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import {
  assertSameMerchant,
  assertStoreAccess,
  resolveStoreId,
} from '../../common/utils/tenant.util';
import { RedisService } from '../redis/redis.service';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { Inventory } from './inventory.entity';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(Inventory)
    private readonly inventoryRepo: Repository<Inventory>,
    private readonly redis: RedisService,
  ) {}

  async listByStore(user: AuthUser, storeIdQuery?: string) {
    const storeId = resolveStoreId(user, storeIdQuery);
    assertStoreAccess(user, storeId);

    const rows = await this.inventoryRepo.find({
      where: { storeId, merchantId: user.merchantId },
      relations: ['product'],
      order: { updatedAt: 'DESC' },
    });

    return rows;
  }

  async getByProduct(user: AuthUser, productId: string) {
    const inventory = await this.inventoryRepo.findOne({
      where: { productId },
      relations: ['product'],
    });

    if (!inventory) {
      throw new NotFoundException('Inventory not found');
    }

    assertSameMerchant(user, inventory.merchantId);
    assertStoreAccess(user, inventory.storeId);

    return inventory;
  }

  async setQuantity(user: AuthUser, dto: AdjustInventoryDto) {
    const inventory = await this.getByProduct(user, dto.productId);
    inventory.quantity = dto.quantity;
    const saved = await this.inventoryRepo.save(inventory);
    await this.redis.del(this.redis.productsByStoreKey(inventory.storeId));
    return saved;
  }

  async ensureAccessible(
    user: AuthUser,
    inventoryId: string,
  ): Promise<Inventory> {
    const inventory = await this.inventoryRepo.findOne({
      where: { id: inventoryId },
    });
    if (!inventory) {
      throw new NotFoundException('Inventory not found');
    }
    if (inventory.merchantId !== user.merchantId) {
      throw new ForbiddenException('Cross-tenant access is not allowed');
    }
    assertStoreAccess(user, inventory.storeId);
    return inventory;
  }
}
