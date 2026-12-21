import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import type { PayMethod } from '../settings/settings.service';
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
class PayLineDto {
  @IsIn(['CASH', 'QRIS', 'DEBIT', 'CREDIT', 'TRANSFER', 'OTHER', 'POINTS']) method: PayMethod;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) amount?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) received?: number;
  @IsOptional() @IsString() @Length(0, 60) ref?: string;
  @IsOptional() @IsIn(['tip', 'change']) overpay?: 'tip' | 'change';
}
class ApprovalDto {
  @IsOptional() @IsString() @Length(4, 6) pin?: string;
  @IsOptional() @IsString() @Length(1, 200) password?: string;
}
class PayDto {
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) received?: number; // format lama
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => PayLineDto) payments?: PayLineDto[];
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
}
class MemberPickDto {
  @IsOptional() @IsString() @Length(0, 36) memberId?: string | null;
}
class DiscountDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) rate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) amount?: number;
  @IsOptional() @IsString() @Length(0, 120) note?: string;
}
class DiscountReqDto extends DiscountDto {
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
}
class AddItemsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
}
class VoidDto {
  @IsString() itemId: string;
  @IsInt() @Min(1) @Max(999) qty: number;
  @IsString() @Length(3, 255, { message: 'Tulis alasan void (minimal 3 huruf)' }) reason: string;
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
}
class CreateOrderDto {
  @IsOptional() @IsString() @Length(8, 64) mutationId?: string;
  @IsIn(['DINE_IN', 'TAKE_AWAY']) type: 'DINE_IN' | 'TAKE_AWAY';
  @IsOptional() @IsString() @Length(0, 10) tableNo?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
  @IsOptional() @ValidateNested() @Type(() => PaymentDto) payment?: PaymentDto;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => PayLineDto) payments?: PayLineDto[];
  @IsOptional() @ValidateNested() @Type(() => DiscountDto) discount?: DiscountDto;
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
  @IsOptional() @IsString() @Length(0, 36) memberId?: string;
}
class CancelDto {
  @IsString() @Length(3, 255, { message: 'Tulis alasan pembatalan (minimal 3 huruf)' }) reason: string;
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
}

@Controller('orders')
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Post() @Menu('pos')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(u, dto);
  }

  @Get('config') @Menu('pos', 'orders')
  config(@CurrentUser() u: AuthUser) {
    return this.orders.config(u);
  }

  /** Tagihan yang belum dibayar (open bill), semua tanggal, untuk dilanjutkan di kasir. */
  @Get('open') @Menu('pos', 'orders')
  open(@CurrentUser() u: AuthUser) {
    return this.orders.openBills(u);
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

  @Post(':id/pay') @HttpCode(200) @Menu('pos', 'orders')
  pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PayDto) {
    const lines = dto.payments ?? (dto.received !== undefined ? [{ method: 'CASH' as const, received: dto.received }] : null);
    if (!lines) throw new BadRequestException('Pilih metode pembayaran');
    return this.orders.pay(u, id, lines, dto.approval);
  }

  /** Pasang/lepas member pada tagihan yang belum dibayar. */
  @Post(':id/member') @HttpCode(200) @Menu('pos', 'orders')
  member(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: MemberPickDto) {
    return this.orders.setMember(u, id, dto.memberId || null);
  }

  /** Open bill: tambah item ke pesanan yang belum dibayar. */
  @Post(':id/items') @HttpCode(200) @Menu('pos', 'orders')
  addItems(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AddItemsDto) {
    return this.orders.addItems(u, id, dto.items);
  }

  @Post(':id/void') @HttpCode(200) @Menu('pos', 'orders')
  voidItem(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: VoidDto) {
    return this.orders.voidItem(u, id, dto.itemId, dto.qty, dto.reason, dto.approval);
  }

  @Post(':id/discount') @HttpCode(200) @Menu('pos', 'orders')
  discount(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: DiscountReqDto) {
    return this.orders.setDiscount(u, id, dto, dto.approval);
  }

  @Post(':id/cancel') @HttpCode(200) @Menu('orders', 'pos')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CancelDto) {
    return this.orders.cancel(u, id, dto.reason, dto.approval);
  }
}
