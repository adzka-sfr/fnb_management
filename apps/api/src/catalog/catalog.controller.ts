import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { CatalogService } from './catalog.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { UPLOAD_DIR } from '../common/upload';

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
  @IsString() categoryId: string;
  @IsString() @Length(1, 120) name: string;
  @IsInt() @Min(0) @Max(100_000_000) price: number;
  @IsOptional() @IsBoolean() isFavorite?: boolean;
  @IsOptional() @IsBoolean() soldOut?: boolean;
}
class ProductPatchDto {
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000) price?: number;
  @IsOptional() @IsBoolean() isFavorite?: boolean;
  @IsOptional() @IsBoolean() soldOut?: boolean;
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

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

@Controller('catalog')
export class CatalogController {
  constructor(private catalog: CatalogService) {}

  /** Data menu lengkap untuk layar kasir dan halaman kelola menu. */
  @Get()
  @Menu('pos', 'products', 'optset')
  all(@CurrentUser() u: AuthUser) {
    return this.catalog.catalog(u.tid!, u.oid);
  }

  @Post('categories') @Roles('OWNER') @Menu('products')
  createCategory(@CurrentUser() u: AuthUser, @Body() dto: CategoryDto) {
    return this.catalog.createCategory(u.tid!, dto);
  }
  @Put('categories/order') @Roles('OWNER') @Menu('products')
  reorder(@CurrentUser() u: AuthUser, @Body() dto: OrderIdsDto) {
    return this.catalog.reorderCategories(u.tid!, dto.ids);
  }
  @Patch('categories/:id') @Roles('OWNER') @Menu('products')
  updateCategory(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CategoryPatchDto) {
    return this.catalog.updateCategory(u.tid!, id, dto);
  }
  @Delete('categories/:id') @Roles('OWNER') @Menu('products')
  deleteCategory(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteCategory(u.tid!, id);
  }

  @Post('products') @Roles('OWNER') @Menu('products')
  createProduct(@CurrentUser() u: AuthUser, @Body() dto: ProductDto) {
    return this.catalog.createProduct(u.tid!, dto);
  }
  @Patch('products/:id') @Roles('OWNER') @Menu('products')
  updateProduct(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ProductPatchDto) {
    return this.catalog.updateProduct(u.tid!, id, dto);
  }
  @Delete('products/:id') @Roles('OWNER') @Menu('products')
  deleteProduct(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteProduct(u.tid!, id);
  }
  @Post('products/:id/image') @Roles('OWNER') @Menu('products')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOAD_DIR,
        filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase() || '.jpg'}`),
      }),
      limits: { fileSize: 2 * 1024 * 1024 },
      fileFilter: (_req, file, cb) =>
        IMAGE_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new BadRequestException('Foto harus JPG, PNG, atau WEBP'), false),
    }),
  )
  uploadImage(@CurrentUser() u: AuthUser, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih file foto dulu (maks. 2 MB)');
    return this.catalog.setImage(u.tid!, id, `/uploads/${file.filename}`);
  }
  @Delete('products/:id/image') @Roles('OWNER') @Menu('products')
  removeImage(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.setImage(u.tid!, id, null);
  }
  @Put('products/:id/modifier-groups') @Roles('OWNER') @Menu('optset')
  setGroups(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: GroupIdsDto) {
    return this.catalog.setProductGroups(u.tid!, id, dto.groupIds);
  }

  @Post('modifier-groups') @Roles('OWNER') @Menu('optset')
  createGroup(@CurrentUser() u: AuthUser, @Body() dto: GroupDto) {
    return this.catalog.createGroup(u.tid!, dto);
  }
  @Put('modifier-groups/:id') @Roles('OWNER') @Menu('optset')
  updateGroup(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: GroupDto) {
    return this.catalog.updateGroup(u.tid!, id, dto);
  }
  @Delete('modifier-groups/:id') @Roles('OWNER') @Menu('optset')
  deleteGroup(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.catalog.deleteGroup(u.tid!, id);
  }
}
