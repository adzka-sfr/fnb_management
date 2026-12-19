import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NAV, NAV_INDEX, NavConfig, NavNode, normalizeNavConfig, FEATURES, StaffRole } from '../common/nav';
import type { AuthUser } from '../common/auth-user';

export type NavRole = 'owner' | StaffRole;

export interface NavItem {
  id: string;
  label: string;
  icon: string;
  kids?: NavItem[];
}

@Injectable()
export class AccessService {
  constructor(private prisma: PrismaService) {}

  /** Fitur aktif untuk outlet = fitur inti + fitur paket tenant, lalu pengecualian per outlet. */
  async featuresFor(tenantId: string, outletId: string | null): Promise<Set<string>> {
    const set = new Set(FEATURES.filter((f) => f.core).map((f) => f.code));
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true, plan: { select: { active: true, features: { select: { featureCode: true } } } } },
    });
    if (!tenant || tenant.status !== 'ACTIVE') return new Set();
    if (tenant.plan?.active) for (const f of tenant.plan.features) set.add(f.featureCode);
    if (outletId) {
      const overrides = await this.prisma.outletFeature.findMany({ where: { outletId } });
      for (const o of overrides) (o.enabled ? set.add(o.featureCode) : set.delete(o.featureCode));
    }
    return set;
  }

  async navConfig(tenantId: string): Promise<NavConfig> {
    const row = await this.prisma.tenantSetting.findUnique({ where: { tenantId_key: { tenantId, key: 'navigation' } } });
    return normalizeNavConfig(row?.value as Partial<NavConfig> | undefined);
  }

  static roleOf(user: AuthUser): NavRole | null {
    if (user.role === 'OWNER') return 'owner';
    if (user.role === 'CASHIER') return 'kasir';
    if (user.role === 'KITCHEN') return 'dapur';
    if (user.role === 'MANAGER') return 'manajer';
    if (user.role === 'WAITER') return 'pelayan';
    if (user.role === 'WAREHOUSE') return 'gudang';
    return null;
  }

  /** Apakah node bisa dibuka: fitur aktif, tidak disembunyikan, dan peran diizinkan. */
  canOpen(id: string, role: NavRole, features: Set<string>, cfg: NavConfig): boolean {
    const n = NAV_INDEX[id];
    if (!n) return false;
    const parent = n.parent ? NAV_INDEX[n.parent] : undefined;
    if (n.feature && !features.has(n.feature)) return false;
    if (cfg.hidden[id] && !n.lock) return false;
    if (parent && cfg.hidden[parent.id] && !parent.lock) return false;
    if (n.ownerOnly || parent?.ownerOnly) return role === 'owner';
    if (role === 'owner') return true;
    const allow = cfg.roleAllow[role];
    if (parent && !allow[parent.id]) return false;
    return !!allow[id];
  }

  /** Pohon menu yang tampil untuk peran ini, sesuai urutan pemilik. */
  tree(role: NavRole, features: Set<string>, cfg: NavConfig): NavItem[] {
    const out: NavItem[] = [];
    for (const id of cfg.order) {
      const n: NavNode | undefined = NAV.find((x) => x.id === id);
      if (!n) continue;
      if (n.kids) {
        if (n.feature && !features.has(n.feature)) continue;
        if (cfg.hidden[n.id] && !n.lock) continue;
        if (n.ownerOnly && role !== 'owner') continue;
        const kids = n.kids.filter((k) => this.canOpen(k.id, role, features, cfg)).map((k) => ({ id: k.id, label: k.label, icon: k.icon }));
        if (kids.length) out.push({ id: n.id, label: n.label, icon: n.icon, kids });
      } else if (this.canOpen(n.id, role, features, cfg)) {
        out.push({ id: n.id, label: n.label, icon: n.icon });
      }
    }
    return out;
  }

  /** 4 menu bar bawah HP: pilihan pemilik yang boleh dibuka, sisanya diisi menu berikutnya. */
  bottom(tree: NavItem[], cfg: NavConfig): string[] {
    const leaves = tree.flatMap((m) => (m.kids ? m.kids : [m])).map((l) => l.id);
    const picked = cfg.bottomPick.filter((id) => leaves.includes(id));
    for (const id of leaves) {
      if (picked.length >= 4) break;
      if (!picked.includes(id)) picked.push(id);
    }
    return picked.slice(0, 4);
  }

  async canUserOpen(user: AuthUser, ids: string[]): Promise<boolean> {
    const role = AccessService.roleOf(user);
    if (!role || !user.tid) return false;
    const [features, cfg] = await Promise.all([this.featuresFor(user.tid, user.oid), this.navConfig(user.tid)]);
    return ids.some((id) => this.canOpen(id, role, features, cfg));
  }
}
