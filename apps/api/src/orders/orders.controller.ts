import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { OrdersService } from './orders.service';
import { CurrentUser, Menu } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';

class OptionPickDto {
  @IsString() groupId: string;
  @IsArray() @IsString({ each: true }) optionIds: string[];
}
class ItemDto {
  @IsString() productId: string;
  @IsInt() @Min(1) @Max(999) qty: number;
  @IsOptional() @IsString() @Length(0, 120) note?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OptionPickDto) options?: OptionPickDto[];
}
class PaymentDto {
  @IsInt() @Min(0) @Max(1_000_000_000) received: number;
}
class CreateOrderDto {
  @IsOptional() @IsString() @Length(8, 64) mutationId?: string;
  @IsIn(['DINE_IN', 'TAKE_AWAY']) type: 'DINE_IN' | 'TAKE_AWAY';
  @IsOptional() @IsString() @Length(0, 10) tableNo?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
  @IsOptional() @ValidateNested() @Type(() => PaymentDto) payment?: PaymentDto;
}
class CancelDto {
  @IsString() @Length(3, 255, { message: 'Tulis alasan pembatalan (minimal 3 huruf)' }) reason: string;
}

@Controller('orders')
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Post() @Menu('pos')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(u, dto);
  }

  @Get() @Menu('orders')
  list(@CurrentUser() u: AuthUser, @Query('date') date?: string, @Query('status') status?: string) {
    return this.orders.list(u, date, status);
  }

  @Get('kitchen') @Menu('kitchen')
  kitchen(@CurrentUser() u: AuthUser) {
    return this.orders.kitchen(u);
  }

  @Post(':id/kitchen-done') @HttpCode(200) @Menu('kitchen')
  kitchenDone(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.orders.kitchenDone(u, id, true);
  }

  @Post(':id/kitchen-undo') @HttpCode(200) @Menu('kitchen')
  kitchenUndo(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.orders.kitchenDone(u, id, false);
  }

  /** Pelayan/kasir menandai pesanan sudah diantar ke meja. */
  @Post(':id/served') @HttpCode(200) @Menu('kitchen', 'orders', 'pos')
  served(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.orders.kitchenStep(u, id, 'served');
  }

  @Post(':id/unserve') @HttpCode(200) @Menu('kitchen', 'orders', 'pos')
  unserve(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.orders.kitchenStep(u, id, 'unserve');
  }

  @Get(':id') @Menu('orders', 'pos')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.orders.get(u, id);
  }

  @Post(':id/pay') @Menu('pos', 'orders')
  pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PaymentDto) {
    return this.orders.pay(u, id, dto.received);
  }

  @Post(':id/cancel') @Menu('orders')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CancelDto) {
    return this.orders.cancel(u, id, dto.reason);
  }
}
