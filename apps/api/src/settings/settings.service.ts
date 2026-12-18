import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface Theme {
  mode: 'light' | 'dark';
  accent: string;
  font: 'jakarta' | 'inter' | 'dmsans';
}

export const DEFAULT_THEME: Theme = { mode: 'light', accent: '#C2410C', font: 'jakarta' };

export function normalizeTheme(raw: Partial<Theme> | null | undefined): Theme {
  const t = { ...DEFAULT_THEME, ...(raw ?? {}) };
  return {
    mode: t.mode === 'dark' ? 'dark' : 'light',
    accent: /^#[0-9a-fA-F]{6}$/.test(t.accent) ? t.accent.toUpperCase() : DEFAULT_THEME.accent,
    font: ['jakarta', 'inter', 'dmsans'].includes(t.font) ? t.font : DEFAULT_THEME.font,
  };
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get<T>(tenantId: string, key: string): Promise<T | undefined> {
    const row = await this.prisma.tenantSetting.findUnique({ where: { tenantId_key: { tenantId, key } } });
    return row?.value as T | undefined;
  }

  async set(tenantId: string, key: string, value: object) {
    await this.prisma.tenantSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, value },
      update: { value },
    });
  }

  async getTheme(tenantId: string): Promise<Theme> {
    return normalizeTheme(await this.get<Theme>(tenantId, 'theme'));
  }
}
