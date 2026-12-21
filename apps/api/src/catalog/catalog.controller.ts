import { CatalogChanged } from '../realtime/realtime.gateway';
import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { CatalogService } from './catalog.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { imageUpload } from '../common/upload';

class CategoryDto {
  @IsString() @Length(1, 80) name: string;
  @IsOptional() @IsString() @Length(1, 30) icon?: string;
}
class CategoryPatchDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @Length(1, 30) icon?: string;
}
class OrderIdsDto {
  @IsArray() @IsString({ each: true }) ids: string[];
}
class ProductDto {
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) lowStockAt?: number | null;
  @IsString() categoryId: string;
  @IsString() @Length(1, 120) name: string;
  @IsInt() @Min(0) @Max(100_000_000) price: number;
  @IsOptional() @IsBoolean() isSignature?: boolean;
  @IsOptional() @IsBoolean() soldOut?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stock?: number | null;
}
class ProductPatchDto {
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) lowStockAt?: number | null;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000) price?: number;
  @IsOptional() @IsBoolean() isSignature?: boolean;
  @IsOptional() @IsBoolean() soldOut?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stock?: number | null;
}
class BulkProductDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @IsString({ each: true }) ids: string[];
  @IsOptional() @IsBoolean() isSignature?: boolean;
  @IsOptional() @IsBoolean() soldOut?: boolean;
  @IsOptional() @IsString() categoryId?: string;
}
class ProductIdsDto {
  @IsArray() @ArrayMaxSize(1000) @IsString({ each: true }) productIds: string[];
}
class StockItemDto {
  @IsString() id: string;
  /** Set jumlah stok. null = tidak dilacak. */
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stock?: number | null;
  /** Tambah/kurangi stok dari jumlah sekarang. */
  @IsOptional() @IsInt() @Min(-1_000_000) @Max(1_000_000) delta?: number;
  /** Batas stok menipis khusus menu ini. null = bawaan. */
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) lowStockAt?: number | null;
}
class StockDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => StockItemDto) items: StockItemDto[];
}
class GroupIdsDto {
  @IsArray() @IsString({ each: true }) groupIds: string[];
}
class OptionDto {
  @IsString() @Length(1, 60) name: string;
  @IsInt() @Min(0) @Max(10_000_000) price: number;
}
class GroupDto {
  @IsString() @Length(1, 60) name: string;
  @IsBoolean() multi: boolean;
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => OptionDto) options: OptionDto[];
}

@Controller('catalog')
@UseInterceptors(CatalogChanged)
export class CatalogController {
  constructor(private catalog: CatalogService) {}

  /** Data menu lengkap untuk layar kasir dan halaman kelola menu. */
  @Get()
  @Menu('pos', 'products', 'optset', 'stock', 'selforder')
  all(@CurrentUser() u: AuthUser) {
    return this.catalog.catalog(u.tid!, u.oid);
  }

  @Post('categories') @Roles('OWNER', 'MANAGER') @Menu('products')
  createCategory(@CurrentUser() u: AuthUser, @Body() dto: CategoryDto) {
    return this.catalog.createCategory(u.tid!, dto);
  }
  @Put('categories/order') @Roles('OWNER', 'MANAGER') @Menu('products')
  reorder(@CurrentUser() u: AuthUser, @Body() dto: OrderIdsDto) {
    return this.catalog.reorderCategories(u.tid!, dto.ids);
  }
  @Patch('categories/:id') @Roles('OWNER', 'MANAGER') @Menu('products')
  updateCategory(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CategoryPatchDto) {
    return this.catalog.updateCategory(u.tid!, id, dto);
  }
  @Delete('categories/:id') @Roles('OWNER', 'MANAGER') @Menu('products')
  deleteCategory(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteCategory(u.tid!, id);
  }

  @Post('products') @Roles('OWNER', 'MANAGER') @Menu('products')
  createProduct(@CurrentUser() u: AuthUser, @Body() dto: ProductDto) {
    return this.catalog.createProduct(u.tid!, dto);
  }
  /** Ubah banyak menu sekaligus: Signature, habis/tersedia, atau pindah kategori. */
  @Patch('products/bulk') @Roles('OWNER', 'MANAGER') @Menu('products')
  bulk(@CurrentUser() u: AuthUser, @Body() dto: BulkProductDto) {
    return this.catalog.bulkUpdate(u.tid!, dto);
  }
  @Patch('stock') @Roles('OWNER', 'MANAGER', 'WAREHOUSE') @Menu('stock')
  stock(@CurrentUser() u: AuthUser, @Body() dto: StockDto) {
    return this.catalog.setStock(u.tid!, dto.items);
  }
  @Patch('products/:id') @Roles('OWNER', 'MANAGER') @Menu('products')
  updateProduct(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ProductPatchDto) {
    return this.catalog.updateProduct(u.tid!, id, dto);
  }
  @Delete('products/:id') @Roles('OWNER', 'MANAGER') @Menu('products')
  deleteProduct(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteProduct(u.tid!, id);
  }
  @Post('products/:id/image') @Roles('OWNER', 'MANAGER') @Menu('products')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  uploadImage(@CurrentUser() u: AuthUser, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih file foto dulu (maks. 2 MB)');
    return this.catalog.setImage(u.tid!, id, `/uploads/${file.filename}`);
  }
  @Delete('products/:id/image') @Roles('OWNER', 'MANAGER') @Menu('products')
  removeImage(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.setImage(u.tid!, id, null);
  }
  @Put('products/:id/modifier-groups') @Roles('OWNER', 'MANAGER') @Menu('optset')
  setGroups(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: GroupIdsDto) {
    return this.catalog.setProductGroups(u.tid!, id, dto.groupIds);
  }

  @Post('modifier-groups') @Roles('OWNER', 'MANAGER') @Menu('optset')
  createGroup(@CurrentUser() u: AuthUser, @Body() dto: GroupDto) {
    return this.catalog.createGroup(u.tid!, dto);
  }
  /** Pasang satu grup opsi ke banyak menu sekaligus (menu yang tidak dipilih dilepas). */
  @Put('modifier-groups/:id/products') @Roles('OWNER', 'MANAGER') @Menu('optset')
  groupProducts(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ProductIdsDto) {
    return this.catalog.setGroupProducts(u.tid!, id, dto.productIds);
  }
  @Put('modifier-groups/:id') @Roles('OWNER', 'MANAGER') @Menu('optset')
  updateGroup(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: GroupDto) {
    return this.catalog.updateGroup(u.tid!, id, dto);
  }
  @Delete('modifier-groups/:id') @Roles('OWNER', 'MANAGER') @Menu('optset')
  deleteGroup(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteGroup(u.tid!, id);
  }
}
