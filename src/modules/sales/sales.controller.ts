import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { SaleStatus } from '../../common/enums/sale-status.enum';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SalesService } from './sales.service';

@Controller('sales')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post()
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @HttpCode(201)
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSaleDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.salesService.createSale(
      user,
      dto,
      idempotencyKey,
    );

    if (result.idempotentReplay) {
      res.status(result.status === SaleStatus.FAILED ? 402 : 200);
    } else if (result.status === SaleStatus.FAILED) {
      res.status(402);
    } else {
      res.status(201);
    }

    return result;
  }

  @Get()
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('storeId') storeId?: string,
  ) {
    return this.salesService.findAll(user, storeId);
  }

  @Get(':id')
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.salesService.findOne(user, id);
  }
}
