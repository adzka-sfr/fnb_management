import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { SettingsService } from '../settings/settings.service';
import type { AuthUser } from '../common/auth-user';
import type { Outlet, User } from '../generated/prisma/client';

const MAX_PIN_FAIL = 5;
const LOCK_MINUTES = 5;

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

  private deviceToken(outlet: Outlet) {
    return this.jwt.signAsync({ typ: 'device', tid: outlet.tenantId, oid: outlet.id }, { expiresIn: '365d' });
  }

  /** Token perangkat menandai tablet/HP kasir terdaftar ke satu outlet. */
  async verifyDevice(token?: string): Promise<Outlet> {
    if (!token) throw new UnauthorizedException('Perangkat belum terdaftar. Pemilik perlu masuk dengan email sekali.');
    let p: { typ?: string; oid?: string };
    try {
      p = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Perangkat perlu didaftarkan ulang');
    }
    if (p.typ !== 'device' || !p.oid) throw new UnauthorizedException('Token perangkat tidak valid');
    const outlet = await this.prisma.outlet.findUnique({ where: { id: p.oid }, include: { tenant: true } });
    if (!outlet || !outlet.active || outlet.tenant.status !== 'ACTIVE') throw new ForbiddenException('Outlet tidak aktif');
    return outlet;
  }

  async loginEmail(email: string, password: string, deviceToken?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user || !user.active || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Email atau kata sandi salah');
    }
    if (user.role === 'SUPER_ADMIN') {
      return { token: await this.session(user, null), deviceToken: null, superAdmin: true };
    }
    if (user.role !== 'OWNER' || !user.tenantId) throw new ForbiddenException('Kasir masuk dengan PIN di perangkat outlet');

    let outlet: Outlet | null = null;
    if (deviceToken) {
      const dev = await this.verifyDevice(deviceToken).catch(() => null);
      if (dev && dev.tenantId === user.tenantId) outlet = dev;
    }
    outlet ??= await this.prisma.outlet.findFirst({ where: { tenantId: user.tenantId, active: true }, orderBy: { createdAt: 'asc' } });
    if (!outlet) throw new ForbiddenException('Belum ada outlet aktif');
    return { token: await this.session(user, outlet.id), deviceToken: await this.deviceToken(outlet), superAdmin: false };
  }

  async deviceInfo(deviceToken?: string) {
    const outlet = await this.verifyDevice(deviceToken);
    const staff = await this.prisma.user.findMany({
      where: {
        tenantId: outlet.tenantId,
        active: true,
        pinHash: { not: null },
        role: { in: ['OWNER', 'CASHIER'] },
        OR: [{ outletId: outlet.id }, { outletId: null }],
      },
      orderBy: [{ role: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, role: true },
    });
    return {
      outlet: { id: outlet.id, name: outlet.name, code: outlet.code, address: outlet.address },
      staff: staff.map((s) => ({ ...s, initials: initials(s.name) })),
      theme: await this.settings.getTheme(outlet.tenantId),
    };
  }

  async loginPin(deviceToken: string | undefined, userId: string, pin: string) {
    const outlet = await this.verifyDevice(deviceToken);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId: outlet.tenantId, active: true, OR: [{ outletId: outlet.id }, { outletId: null }] },
    });
    if (!user || !user.pinHash) throw new UnauthorizedException('Karyawan tidak ditemukan');
    if (user.pinLockedUntil && user.pinLockedUntil > new Date()) {
      const mins = Math.ceil((user.pinLockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`Terlalu banyak PIN salah. Coba lagi dalam ${mins} menit.`);
    }
    if (!/^\d{4,6}$/.test(pin) || !(await bcrypt.compare(pin, user.pinHash))) {
      const fails = user.failedPinCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: fails >= MAX_PIN_FAIL ? { failedPinCount: 0, pinLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) } : { failedPinCount: fails },
      });
      throw new UnauthorizedException(
        fails >= MAX_PIN_FAIL ? `PIN salah ${MAX_PIN_FAIL} kali. Dikunci ${LOCK_MINUTES} menit.` : `PIN salah. Sisa ${MAX_PIN_FAIL - fails} percobaan.`,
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
      return { user: base, outlet: null, features: [], nav: [], bottom: [], theme: null };
    }
    const role = AccessService.roleOf(auth)!;
    const [outlet, features, cfg, theme] = await Promise.all([
      this.prisma.outlet.findUnique({ where: { id: auth.oid! } }),
      this.access.featuresFor(auth.tid, auth.oid),
      this.access.navConfig(auth.tid),
      this.settings.getTheme(auth.tid),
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
    };
  }
}
