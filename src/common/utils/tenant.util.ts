import {
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Role } from '../enums/role.enum';
import { AuthUser } from '../interfaces/jwt-payload.interface';

/**
 * Resolve the store scope for the current user.
 * Store-scoped users can only access their own store.
 * Merchant admins must pass storeId explicitly.
 */
export function resolveStoreId(
  user: AuthUser,
  requestedStoreId?: string,
): string {
  if (user.role === Role.MERCHANT_ADMIN) {
    if (!requestedStoreId) {
      throw new BadRequestException('storeId is required for merchant admins');
    }
    return requestedStoreId;
  }

  if (!user.storeId) {
    throw new ForbiddenException('User is not assigned to a store');
  }

  if (requestedStoreId && requestedStoreId !== user.storeId) {
    throw new ForbiddenException('Cross-store access is not allowed');
  }

  return user.storeId;
}

export function assertSameMerchant(
  user: AuthUser,
  resourceMerchantId: string,
): void {
  if (user.merchantId !== resourceMerchantId) {
    throw new ForbiddenException('Cross-tenant access is not allowed');
  }
}

export function assertStoreAccess(user: AuthUser, storeId: string): void {
  if (user.role === Role.MERCHANT_ADMIN) {
    return;
  }
  if (user.storeId !== storeId) {
    throw new ForbiddenException('Cross-store access is not allowed');
  }
}
