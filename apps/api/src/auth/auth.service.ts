import { STAFF_DB_ROLES } from '../common/auth-user';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService, idleFor } from '../settings/settings.service';
import type { AuthUser } from '../common/auth-user';
import type { Device, Outlet, User } from '../generated/prisma/client';

const MAX_PIN_FAIL = 5;
const LOCK_MINUTES = 5;

/** Nama perangkat singkat dari user agent, mis. "Perangkat pemilik · Mac Chrome". */
export function deviceName(ua: string | undefined, prefix: string) {
  const u = ua ?? '';
  const os = /iPad/.test(u) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac OS X|Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '';
  const br = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  const tail = [os, br].filter(Boolean).join(' ');
  return (tail ? `${prefix} · ${tail}` : prefix).slice(0, 60);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /[A-Za-z]/.test(w[0] ?? ''))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private access: AccessService,
    private settings: SettingsService,
    private rt: RealtimeGateway,
  ) {}

  private session(user: User, outletId: string | null) {
    const payload: AuthUser & { typ: string } = {
      typ: 'session',
      sub: user.id,
      tid: user.tenantId,
      oid: outletId,
      role: user.role,
      name: user.name,
    };
    return this.jwt.signAsync(payload, { expiresIn: '14h' });
  }

  private deviceToken(device: Device) {
    return this.jwt.signAsync({ typ: 'device', tid: device.tenantId, oid: device.outletId, did: device.id }, { expiresIn: '365d' });
  }

  /** Token perangkat menandai tablet/HP/laptop yang sudah didaftarkan pemilik ke satu outlet. */
  async verifyDevice(token?: string): Promise<Outlet & { device: Device }> {
    if (!token) throw new UnauthorizedException('Perangkat belum terdaftar. Buka link aktivasi dari pemilik, atau pemilik masuk dengan email.');
    let p: { typ?: string; oid?: string; did?: string };
    try {
      p = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Perangkat perlu didaftarkan ulang');
    }
    if (p.typ !== 'device' || !p.oid || !p.did) throw new UnauthorizedException('Perangkat perlu didaftarkan ulang');
    const device = await this.prisma.device.findUnique({ where: { id: p.did }, include: { outlet: { include: { tenant: true } } } });
    if (!device || device.revokedAt || device.outletId !== p.oid) throw new UnauthorizedException('Perangkat ini sudah dicabut pemilik. Minta link aktivasi baru.');
    const outlet = device.outlet;
    if (!outlet.active || outlet.tenant.status !== 'ACTIVE') throw new ForbiddenException('Outlet tidak aktif');
    if (!device.lastSeenAt || Date.now() - device.lastSeenAt.getTime() > 60_000) {
      await this.prisma.device.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
    }
    const { outlet: _o, ...dev } = device;
    return { ...outlet, device: dev as Device };
  }

  async loginEmail(email: string, password: string, deviceToken?: string, userAgent?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user || !user.active || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Email atau kata sandi salah');
    }
    if (user.role === 'SUPER_ADMIN') {
      return { token: await this.session(user, null), deviceToken: null, superAdmin: true };
    }
    if (user.role !== 'OWNER' || !user.tenantId) throw new ForbiddenException('Kasir dan dapur masuk dengan PIN di perangkat outlet');

    // Perangkat yang sudah terdaftar tetap dipakai; kalau belum, perangkat ini didaftarkan atas nama pemilik.
    if (deviceToken) {
      const dev = await this.verifyDevice(deviceToken).catch(() => null);
      if (dev && dev.tenantId === user.tenantId) {
        return { token: await this.session(user, dev.id), deviceToken, superAdmin: false };
      }
    }
    const outlet = await this.prisma.outlet.findFirst({ where: { tenantId: user.tenantId, active: true }, orderBy: { createdAt: 'asc' } });
    if (!outlet) throw new ForbiddenException('Belum ada outlet aktif');
    const device = await this.prisma.device.create({
      data: { tenantId: outlet.tenantId, outletId: outlet.id, name: deviceName(userAgent, 'Perangkat pemilik'), activatedAt: new Date(), lastSeenAt: new Date(), userAgent: userAgent?.slice(0, 255) },
    });
    return { token: await this.session(user, outlet.id), deviceToken: await this.deviceToken(device), superAdmin: false };
  }

  /** Info link aktivasi sebelum dipakai (untuk layar konfirmasi). */
  async activationInfo(code: string) {
    const d = await this.prisma.device.findUnique({ where: { activationCode: code }, include: { outlet: true } });
    if (!d || d.revokedAt || d.activatedAt || !d.codeExpiresAt || d.codeExpiresAt < new Date()) {
      throw new NotFoundException('Link aktivasi tidak berlaku: sudah dipakai perangkat lain, dicabut, atau kedaluwarsa. Minta pemilik membuat link baru.');
    }
    return { deviceName: d.name, outlet: { name: d.outlet.name, address: d.outlet.address }, expiresAt: d.codeExpiresAt };
  }

  /** Pakai link aktivasi: hanya perangkat pertama yang berhasil, link langsung hangus. */
  async activate(code: string, userAgent?: string) {
    await this.activationInfo(code);
    const target = await this.prisma.device.findUniqueOrThrow({ where: { activationCode: code } });
    const res = await this.prisma.device.updateMany({
      where: { id: target.id, activationCode: code, activatedAt: null, revokedAt: null },
      data: { activationCode: null, codeExpiresAt: null, activatedAt: new Date(), lastSeenAt: new Date(), userAgent: userAgent?.slice(0, 255) },
    });
    if (res.count !== 1) throw new NotFoundException('Link aktivasi baru saja dipakai perangkat lain. Minta pemilik membuat link baru.');
    const device = await this.prisma.device.findUniqueOrThrow({ where: { id: target.id } });
    return { deviceToken: await this.deviceToken(device) };
  }

  async deviceInfo(deviceToken?: string) {
    const outlet = await this.verifyDevice(deviceToken);
    const staff = await this.prisma.user.findMany({
      where: {
        tenantId: outlet.tenantId,
        active: true,
        pinHash: { not: null },
        role: { in: [...STAFF_DB_ROLES] }, // pemilik masuk dengan email + kata sandi, bukan PIN
        OR: [{ outletId: outlet.id }, { outletId: null }],
      },
      orderBy: [{ role: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, role: true },
    });
    const allowed = staffFilter(outlet.device.staffIds);
    return {
      outlet: { id: outlet.id, name: outlet.name, code: outlet.code, address: outlet.address },
      device: { id: outlet.device.id, name: outlet.device.name },
      staff: staff.filter((s) => !allowed || allowed.has(s.id)).map((s) => ({ ...s, initials: initials(s.name) })),
      theme: await this.settings.getTheme(outlet.tenantId),
    };
  }

  async loginPin(deviceToken: string | undefined, userId: string, pin: string) {
    const outlet = await this.verifyDevice(deviceToken);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId: outlet.tenantId, active: true, OR: [{ outletId: outlet.id }, { outletId: null }] },
    });
    if (user?.role === 'OWNER') throw new ForbiddenException('Pemilik masuk dengan email dan kata sandi, bukan PIN');
    if (!user || !user.pinHash) throw new UnauthorizedException('Karyawan tidak ditemukan');
    const allowed = staffFilter(outlet.device.staffIds);
    if (allowed && !allowed.has(user.id)) throw new ForbiddenException('Akun ini tidak diizinkan masuk di perangkat ini');
    if (user.pinLockedUntil && user.pinLockedUntil > new Date()) {
      const mins = Math.ceil((user.pinLockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`Terlalu banyak PIN salah. Coba lagi dalam ${mins} menit, atau minta pemilik membuka kunci.`);
    }
    if (!/^\d{4,6}$/.test(pin) || !(await bcrypt.compare(pin, user.pinHash))) {
      const fails = user.failedPinCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: fails >= MAX_PIN_FAIL ? { failedPinCount: 0, pinLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) } : { failedPinCount: fails },
      });
      if (fails >= MAX_PIN_FAIL) this.rt.emit(outlet.id, 'notif');
      throw new UnauthorizedException(
        fails >= MAX_PIN_FAIL ? `PIN salah ${MAX_PIN_FAIL} kali. Dikunci ${LOCK_MINUTES} menit, atau minta pemilik membuka kunci.` : `PIN salah. Sisa ${MAX_PIN_FAIL - fails} percobaan.`,
      );
    }
    if (user.failedPinCount || user.pinLockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedPinCount: 0, pinLockedUntil: null } });
    }
    return { token: await this.session(user, outlet.id) };
  }

  async me(auth: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id: auth.sub } });
    if (!user || !user.active) throw new UnauthorizedException('Akun tidak aktif');
    const base = { id: user.id, name: user.name, role: user.role, initials: initials(user.name) };
    if (user.role === 'SUPER_ADMIN' || !auth.tid) {
      return { user: base, outlet: null, features: [], nav: [], bottom: [], theme: null, security: null, receipt: null };
    }
    const role = AccessService.roleOf(auth)!;
    const [outlet, features, cfg, theme, security, receipt] = await Promise.all([
      this.prisma.outlet.findUnique({ where: { id: auth.oid! } }),
      this.access.featuresFor(auth.tid, auth.oid),
      this.access.navConfig(auth.tid),
      this.settings.getTheme(auth.tid),
      this.settings.getSecurity(auth.tid),
      this.settings.getReceipt(auth.tid),
    ]);
    if (!outlet) throw new BadRequestException('Outlet tidak ditemukan');
    const nav = this.access.tree(role, features, cfg);
    return {
      user: base,
      outlet: { id: outlet.id, name: outlet.name, code: outlet.code, address: outlet.address, taxRate: outlet.taxRate, receiptFooter: outlet.receiptFooter },
      features: [...features],
      nav,
      bottom: this.access.bottom(nav, cfg),
      theme,
      security: { idleMinutes: idleFor(security, user.role, user.idleMinutes) },
      receipt,
    };
  }
}

/** Daftar karyawan yang boleh tampil di perangkat; null = semua karyawan outlet. */
function staffFilter(raw: unknown): Set<string> | null {
  return Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === 'string')) : null;
}
