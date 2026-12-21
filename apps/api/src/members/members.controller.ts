import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService, normalizeMembers } from '../settings/settings.service';
import { SettingsModule } from '../settings/settings.module';
import { AuditService } from '../control/approval.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { Prisma } from '../generated/prisma/client';

/** Nomor HP dinormalkan: hanya angka, +62/62 menjadi 0. */
export function normalizePhone(raw: string) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  return d;
}

class MemberDto {
  @IsString() @Length(2, 120, { message: 'Nama minimal 2 huruf' }) name: string;
  @IsString() @Length(8, 20, { message: 'Nomor HP 8 sampai 15 angka' }) phone: string;
  @IsOptional() @IsString() @Length(0, 190) email?: string;
  @IsOptional() @IsString() @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'Format tanggal lahir YYYY-MM-DD' }) birthday?: string;
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}
class PointsDto {
  @IsInt() @Min(-1_000_000) @Max(1_000_000) delta: number;
  @IsString() @Length(3, 120, { message: 'Tulis alasan (minimal 3 huruf)' }) note: string;
}
class MemberSettingDto {
  @IsInt() @Min(0) @Max(10_000_000) earnPer: number;
  @IsInt() @Min(1) @Max(1_000_000) pointValue: number;
  @IsInt() @Min(0) @Max(1_000_000) minRedeem: number;
}

const pick = { id: true, name: true, phone: true, email: true, birthday: true, note: true, points: true, totalSpent: true, visits: true, lastVisit: true, createdAt: true } satisfies Prisma.MemberSelect;
const present = (m: Prisma.MemberGetPayload<{ select: typeof pick }>) => ({ ...m, birthday: m.birthday ? m.birthday.toISOString().slice(0, 10) : null });

/** Member: data pelanggan, poin dari belanja, tukar poin sebagai pembayaran di kasir. */
@Controller('members')
export class MembersController {
  constructor(private prisma: PrismaService, private settings: SettingsService, private rt: RealtimeGateway, private audit: AuditService) {}

  @Get('settings') @Menu('members', 'pos')
  getSettings(@CurrentUser() u: AuthUser) {
    return this.settings.getMembers(u.tid!);
  }

  @Put('settings') @Roles('OWNER') @Menu('members')
  async putSettings(@CurrentUser() u: AuthUser, @Body() dto: MemberSettingDto) {
    const v = normalizeMembers(dto);
    await this.settings.set(u.tid!, 'members', v);
    this.rt.emit(u.oid, 'members', 'shift');
    return v;
  }

  /** Cari member (nama atau nomor HP). Tanpa kata kunci: member terakhir datang. */
  @Get() @Menu('members', 'pos')
  async list(@CurrentUser() u: AuthUser, @Query('q') q?: string, @Query('take') take?: string) {
    const term = (q ?? '').trim();
    const digits = normalizePhone(term);
    const where: Prisma.MemberWhereInput = { tenantId: u.tid!, deletedAt: null };
    if (term) where.OR = [{ name: { contains: term } }, ...(digits.length >= 3 ? [{ phone: { contains: digits.replace(/^0/, '') } }] : [])];
    const [rows, total] = await Promise.all([
      this.prisma.member.findMany({ where, orderBy: term ? [{ name: 'asc' }] : [{ lastVisit: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }], take: Math.min(200, Math.max(1, Number(take) || 50)), select: pick }),
      this.prisma.member.count({ where: { tenantId: u.tid!, deletedAt: null } }),
    ]);
    return { total, members: rows.map(present) };
  }

  @Get(':id') @Menu('members', 'pos')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const m = await this.prisma.member.findFirst({ where: { id, tenantId: u.tid!, deletedAt: null }, select: pick });
    if (!m) throw new NotFoundException('Member tidak ditemukan');
    const orders = await this.prisma.order.findMany({
      where: { memberId: id, tenantId: u.tid! },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, no: true, status: true, total: true, pointsEarned: true, pointsUsed: true, createdAt: true, items: { select: { name: true, qty: true } } },
    });
    const log = await this.prisma.auditLog.findMany({ where: { tenantId: u.tid!, entity: 'member', entityId: id }, orderBy: { createdAt: 'desc' }, take: 20, select: { summary: true, userName: true, createdAt: true } });
    return {
      ...present(m),
      orders: orders.map((o) => ({ ...o, items: o.items.filter((i) => i.qty > 0).map((i) => `${i.qty}× ${i.name}`).join(', ') })),
      log,
    };
  }

  private async save(u: AuthUser, dto: MemberDto, id?: string) {
    const phone = normalizePhone(dto.phone);
    if (!/^0\d{7,14}$/.test(phone)) throw new BadRequestException('Nomor HP tidak valid (contoh 0812xxxxxxx)');
    const dup = await this.prisma.member.findFirst({ where: { tenantId: u.tid!, phone, ...(id ? { id: { not: id } } : {}) }, select: { id: true, name: true, deletedAt: true } });
    const data = {
      name: dto.name.trim(),
      phone,
      email: dto.email?.trim() || null,
      birthday: dto.birthday ? new Date(dto.birthday + 'T00:00:00Z') : null,
      note: dto.note?.trim() || null,
    };
    if (dup && !dup.deletedAt) throw new BadRequestException(`Nomor ${phone} sudah terdaftar atas nama ${dup.name}`);
    let m;
    if (dup && dup.deletedAt && !id) {
      // nomor pernah dihapus: hidupkan lagi dengan poin awal 0
      m = await this.prisma.member.update({ where: { id: dup.id }, data: { ...data, deletedAt: null, points: 0, totalSpent: 0, visits: 0, lastVisit: null }, select: pick });
    } else if (id) {
      if (dup) await this.prisma.member.delete({ where: { id: dup.id } }).catch(() => undefined);
      const r = await this.prisma.member.updateMany({ where: { id, tenantId: u.tid!, deletedAt: null }, data });
      if (r.count !== 1) throw new NotFoundException('Member tidak ditemukan');
      m = await this.prisma.member.findUniqueOrThrow({ where: { id }, select: pick });
    } else {
      m = await this.prisma.member.create({ data: { ...data, tenantId: u.tid! }, select: pick });
    }
    this.rt.emit(u.oid, 'members');
    return present(m);
  }

  /** Kasir boleh mendaftarkan member baru langsung dari layar kasir. */
  @Post() @Menu('members', 'pos')
  create(@CurrentUser() u: AuthUser, @Body() dto: MemberDto) {
    return this.save(u, dto);
  }

  @Put(':id') @Menu('members')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: MemberDto) {
    return this.save(u, dto, id);
  }

  @Delete(':id') @Menu('members')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    if (u.role !== 'OWNER' && u.role !== 'MANAGER') throw new ForbiddenException('Hanya pemilik atau manajer yang bisa menghapus member');
    const r = await this.prisma.member.updateMany({ where: { id, tenantId: u.tid!, deletedAt: null }, data: { deletedAt: new Date() } });
    if (r.count !== 1) throw new NotFoundException('Member tidak ditemukan');
    this.rt.emit(u.oid, 'members');
    return { ok: true };
  }

  /** Koreksi poin manual (mis. kompensasi), tercatat di jejak aktivitas. */
  @Post(':id/points') @HttpCode(200) @Menu('members')
  async points(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PointsDto) {
    if (u.role !== 'OWNER' && u.role !== 'MANAGER') throw new ForbiddenException('Hanya pemilik atau manajer yang bisa mengubah poin');
    if (!dto.delta) throw new BadRequestException('Isi jumlah poin');
    const m = await this.prisma.$transaction(async (tx) => {
      const r = await tx.member.updateMany({ where: { id, tenantId: u.tid!, deletedAt: null, ...(dto.delta < 0 ? { points: { gte: -dto.delta } } : {}) }, data: { points: { increment: dto.delta } } });
      if (r.count !== 1) throw new BadRequestException('Member tidak ditemukan atau poinnya tidak cukup');
      const after = await tx.member.findUniqueOrThrow({ where: { id }, select: pick });
      await this.audit.log(u, 'member.points', `Poin ${after.name} ${dto.delta > 0 ? '+' : ''}${dto.delta} (jadi ${after.points}): ${dto.note.trim()}`, { entity: 'member', entityId: id, tx, detail: { delta: dto.delta, note: dto.note.trim() } });
      return after;
    });
    this.rt.emit(u.oid, 'members');
    return present(m);
  }
}

@Module({ imports: [SettingsModule], controllers: [MembersController] })
export class MembersModule {}
