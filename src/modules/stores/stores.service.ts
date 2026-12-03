import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { Store } from './store.entity';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private readonly storesRepo: Repository<Store>,
  ) {}

  async listForUser(user: AuthUser) {
    if (user.role === Role.MERCHANT_ADMIN) {
      return this.storesRepo.find({
        where: { merchantId: user.merchantId, isActive: true },
        order: { name: 'ASC' },
      });
    }

    if (!user.storeId) {
      return [];
    }

    return this.storesRepo.find({
      where: {
        id: user.storeId,
        merchantId: user.merchantId,
        isActive: true,
      },
    });
  }

  async findOne(user: AuthUser, storeId: string) {
    const store = await this.storesRepo.findOne({ where: { id: storeId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    if (store.merchantId !== user.merchantId) {
      throw new ForbiddenException('Cross-tenant access is not allowed');
    }
    if (user.role !== Role.MERCHANT_ADMIN && user.storeId !== storeId) {
      throw new ForbiddenException('Cross-store access is not allowed');
    }
    return store;
  }
}
