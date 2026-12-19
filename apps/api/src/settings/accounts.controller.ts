import { STAFF_DB_ROLES, type StaffDbRole } from '../common/auth-user';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { initials } from '../auth/auth.service';

class AccountDto {
  @IsString() @Length(1, 120) name: string;
  @IsIn([...STAFF_DB_ROLES]) role: StaffDbRole;
  @Matches(/^\d{4}$/, { message: 'PIN berupa 4 angka' }) pin: string;
}
class AccountPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsIn([...STAFF_DB_ROLES]) role?: StaffDbRole;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'PIN berupa 4 angka' }) pin?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** Akun karyawan (kasir dan dapur): tambah, ganti PIN, nonaktifkan, dan buka kunci PIN. Khusus pemilik. */
@Controller('accounts')
@Roles('OWNER')
export class AccountsController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway) {}

  private async staff(u: AuthUser, id: string) {
    const s = await this.prisma.user.findFirst({ where: { id, tenantId: u.tid!, role: { in: [...STAFF_DB_ROLES] } } });
    if (!s) throw new NotFoundException('Akun tidak ditemukan');
    return s;
  }

  @Get() @Menu('accounts')
  async list(@CurrentUser() u: AuthUser) {
    const users = await this.prisma.user.findMany({
      where: { tenantId: u.tid!, role: { in: ['OWNER', ...STAFF_DB_ROLES] } },
      orderBy: [{ active: 'desc' }, { role: 'asc' }, { name: 'asc' }],
    });
    const now = new Date();
    return users.map((x) => ({
      id: x.id,
      name: x.name,
      initials: initials(x.name),
      role: x.role,
      email: x.role === 'OWNER' ? x.email : null,
      active: x.active,
      locked: !!x.pinLockedUntil && x.pinLockedUntil > now,
      lockedUntil: x.pinLockedUntil && x.pinLockedUntil > now ? x.pinLockedUntil : null,
      failedPinCount: x.failedPinCount,
    }));
  }

  @Post() @Menu('accounts')
  async create(@CurrentUser() u: AuthUser, @Body() dto: AccountDto) {
    const a = await this.prisma.user.create({
      data: { tenantId: u.tid!, outletId: u.oid, name: dto.name.trim(), role: dto.role, pinHash: await bcrypt.hash(dto.pin, 10) },
    });
    return { id: a.id };
  }

  @Patch(':id') @Menu('accounts')
  async update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AccountPatchDto) {
    await this.staff(u, id);
    if (dto.name !== undefined && !dto.name.trim()) throw new BadRequestException('Nama wajib diisi');
    await this.prisma.user.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        role: dto.role,
        active: dto.active,
        // ganti PIN sekaligus membuka kunci
        ...(dto.pin ? { pinHash: await bcrypt.hash(dto.pin, 10), failedPinCount: 0, pinLockedUntil: null } : {}),
      },
    });
    return { ok: true };
  }

  /** Buka kunci akun yang terkunci karena PIN salah berkali-kali. */
  @Post(':id/unlock') @HttpCode(200) @Menu('accounts')
  async unlock(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.staff(u, id);
    await this.prisma.user.update({ where: { id }, data: { failedPinCount: 0, pinLockedUntil: null } });
    this.rt.emit(u.oid, 'notif');
    return { ok: true };
  }
}
