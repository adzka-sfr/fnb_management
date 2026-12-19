import { STAFF_DB_ROLES } from '../common/auth-user';
import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { IsArray, IsOptional, IsString, Length } from 'class-validator';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';

class DeviceDto {
  @IsString() @Length(1, 60) name: string;
}
class DeviceStaffDto {
  @IsOptional() @IsArray() @IsString({ each: true }) staffIds: string[] | null;
}

const LINK_HOURS = 24;

/** Alamat IPv4 server di jaringan lokal, untuk link yang dibuka dari HP/tablet di Wi-Fi yang sama. */
export function lanAddresses() {
  const out: { name: string; address: string }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, address: a.address });
    }
  }
  // Wi-Fi/ethernet biasa (en0, eth0, wlan0) didahulukan
  return out.sort((a, b) => Number(/^(en|eth|wl)/.test(b.name)) - Number(/^(en|eth|wl)/.test(a.name)));
}

/** Perangkat terdaftar per outlet. Link aktivasi sekali pakai: setelah dipakai satu perangkat, perangkat lain tidak bisa memakainya. */
@Controller('devices')
@Roles('OWNER')
export class DevicesController {
  constructor(private prisma: PrismaService) {}

  @Get() @Menu('devices')
  async list(@CurrentUser() u: AuthUser) {
    const devices = await this.prisma.device.findMany({ where: { outletId: u.oid!, revokedAt: null }, orderBy: { createdAt: 'desc' } });
    const now = new Date();
    return {
      addresses: lanAddresses(),
      devices: devices.map((d) => ({
        id: d.id,
        name: d.name,
        status: d.activatedAt ? 'ACTIVE' : d.codeExpiresAt && d.codeExpiresAt > now ? 'WAITING' : 'EXPIRED',
        code: d.activatedAt ? null : d.activationCode,
        codeExpiresAt: d.activatedAt ? null : d.codeExpiresAt,
        activatedAt: d.activatedAt,
        lastSeenAt: d.lastSeenAt,
        userAgent: d.userAgent,
        staffIds: Array.isArray(d.staffIds) ? d.staffIds : null,
        createdAt: d.createdAt,
      })),
    };
  }

  private code() {
    return randomBytes(12).toString('base64url');
  }

  @Post() @Menu('devices')
  async create(@CurrentUser() u: AuthUser, @Body() dto: DeviceDto) {
    const d = await this.prisma.device.create({
      data: { tenantId: u.tid!, outletId: u.oid!, name: dto.name.trim(), activationCode: this.code(), codeExpiresAt: new Date(Date.now() + LINK_HOURS * 3600_000) },
    });
    return { id: d.id, code: d.activationCode, codeExpiresAt: d.codeExpiresAt };
  }

  private async one(u: AuthUser, id: string) {
    const d = await this.prisma.device.findFirst({ where: { id, outletId: u.oid!, revokedAt: null } });
    if (!d) throw new NotFoundException('Perangkat tidak ditemukan');
    return d;
  }

  /** Pilih karyawan yang tampil di layar PIN perangkat ini. null = semua karyawan outlet. */
  @Patch(':id/staff') @Menu('devices')
  async staff(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: DeviceStaffDto) {
    await this.one(u, id);
    let ids: string[] | null = null;
    if (dto.staffIds) {
      const valid = await this.prisma.user.findMany({ where: { tenantId: u.tid!, id: { in: dto.staffIds }, role: { in: [...STAFF_DB_ROLES] } }, select: { id: true } });
      ids = valid.map((v) => v.id);
    }
    await this.prisma.device.update({ where: { id }, data: { staffIds: ids ?? Prisma.DbNull } });
    return { ok: true, staffIds: ids };
  }

  @Patch(':id') @Menu('devices')
  async rename(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: DeviceDto) {
    await this.one(u, id);
    await this.prisma.device.update({ where: { id }, data: { name: dto.name.trim() } });
    return { ok: true };
  }

  /**
   * Buat link baru untuk perangkat ini. Perangkat lama (jika sudah aktif) langsung dicabut,
   * jadi link baru hanya berlaku untuk satu perangkat berikutnya.
   */
  @Post(':id/relink') @Menu('devices')
  async relink(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const old = await this.one(u, id);
    const [, d] = await this.prisma.$transaction([
      this.prisma.device.update({ where: { id }, data: { revokedAt: new Date(), activationCode: null } }),
      this.prisma.device.create({
        data: { tenantId: old.tenantId, outletId: old.outletId, name: old.name, activationCode: this.code(), codeExpiresAt: new Date(Date.now() + LINK_HOURS * 3600_000) },
      }),
    ]);
    return { id: d.id, code: d.activationCode, codeExpiresAt: d.codeExpiresAt };
  }

  /** Cabut perangkat: perangkat itu harus diaktifkan ulang dengan link baru. */
  @Delete(':id') @Menu('devices')
  async revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.one(u, id);
    await this.prisma.device.update({ where: { id }, data: { revokedAt: new Date(), activationCode: null } });
    return { ok: true };
  }
}
