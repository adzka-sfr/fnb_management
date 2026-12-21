import { CallHandler, ExecutionContext, Global, Injectable, Logger, Module, NestInterceptor } from '@nestjs/common';
import { tap } from 'rxjs';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Kabar realtime antar perangkat satu outlet (kasir, dapur, pemilik).
 * Server hanya mengirim "ada yang berubah" (orders, tables, notif, stock); tiap layar lalu memuat ulang datanya.
 * Kalau koneksi putus, layar tetap memuat ulang berkala (polling) sebagai cadangan.
 */
export type RtTopic = 'orders' | 'tables' | 'notif' | 'stock' | 'catalog' | 'ingredients' | 'kitchen-settings' | 'shift' | 'members' | 'requests';

@Injectable()
@WebSocketGateway({ path: '/api/socket.io', cors: { origin: process.env.CORS_ORIGIN?.split(',') ?? false } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;
  private log = new Logger('Realtime');

  constructor(private jwt: JwtService, private prisma: PrismaService) {}

  /** Status terakhir tiap layar pelanggan, supaya layar yang baru tersambung langsung tampil isi keranjang. */
  readonly displayState = new Map<string, unknown>();

  async handleConnection(client: Socket) {
    const token = String(client.handshake.auth?.token ?? '');
    const display = String(client.handshake.auth?.display ?? '');
    const table = String(client.handshake.auth?.table ?? '');
    try {
      if (display) {
        // layar pelanggan (monitor kedua / tablet): hanya menerima isi keranjang dari kasirnya
        const d = await this.prisma.customerDisplay.findUnique({ where: { token: display } });
        if (!d || d.revokedAt) throw new Error('layar dicabut');
        await client.join(`display:${d.id}`);
        client.emit('ready', { display: d.id });
        const last = this.displayState.get(d.id);
        if (last) client.emit('state', last);
        return;
      }
      if (table) {
        // pelanggan yang memindai QR meja: hanya kabar "ada yang berubah", tanpa isi data
        const t = await this.prisma.diningTable.findUnique({ where: { qrToken: table }, select: { outletId: true, deletedAt: true, active: true } });
        if (!t || t.deletedAt || !t.active) throw new Error('QR meja tidak berlaku');
        await client.join(`guests:${t.outletId}`);
        client.emit('ready', {});
        return;
      }
      const u = await this.jwt.verifyAsync<AuthUser & { typ?: string }>(token);
      if (u.typ !== 'session' || !u.oid) throw new Error('bukan sesi outlet');
      await client.join(`outlet:${u.oid}`);
      client.emit('ready', { outletId: u.oid });
    } catch {
      client.emit('denied');
      client.disconnect(true);
    }
  }

  /** Kirim kabar ke semua perangkat di outlet. Tidak pernah melempar error ke pemanggil. */
  emit(outletId: string | null | undefined, ...topics: RtTopic[]) {
    if (!outletId || !this.server) return;
    try {
      for (const t of topics) {
        this.server.to(`outlet:${outletId}`).emit('changed', { topic: t, at: Date.now() });
        if (t === 'orders' || t === 'catalog' || t === 'requests') this.server.to(`guests:${outletId}`).emit('changed', { topic: t, at: Date.now() });
      }
    } catch (e) {
      this.log.warn(`gagal kirim kabar: ${(e as Error).message}`);
    }
  }

  /** Kirim isi keranjang/pembayaran ke layar pelanggan. */
  toDisplay(displayId: string, state: unknown) {
    this.displayState.set(displayId, state);
    try {
      this.server?.to(displayRoom(displayId)).emit('state', state);
    } catch (e) {
      this.log.warn(`gagal kirim ke layar: ${(e as Error).message}`);
    }
  }

  /** Kabar khusus ke perangkat outlet, mis. pelanggan menekan "Pesanan sudah benar" di layar pelanggan. */
  event(outletId: string, name: string, payload: unknown) {
    try {
      this.server?.to(`outlet:${outletId}`).emit(name, payload);
    } catch (e) {
      this.log.warn(`gagal kirim kabar: ${(e as Error).message}`);
    }
  }

  /** Putuskan layar yang dicabut. */
  kickDisplay(displayId: string) {
    this.displayState.delete(displayId);
    try {
      this.server?.to(displayRoom(displayId)).emit('denied');
      this.server?.in(displayRoom(displayId)).disconnectSockets(true);
    } catch {
      /* abaikan */
    }
  }
}

export interface DisplayEvent {
  outletId: string;
  displayId: string;
  name: string;
}

/** Kirim ke satu layar pelanggan. */
export function displayRoom(id: string) {
  return `display:${id}`;
}

/** Setelah permintaan ubah data (POST/PUT/PATCH/DELETE) berhasil, kabari perangkat lain di outlet. */
@Injectable()
export class CatalogChanged implements NestInterceptor {
  constructor(private rt: RealtimeGateway) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<{ method: string; user?: AuthUser }>();
    return next.handle().pipe(
      tap(() => {
        if (req.method !== 'GET') this.rt.emit(req.user?.oid, 'catalog', 'stock');
      }),
    );
  }
}

@Global()
@Module({ providers: [RealtimeGateway, CatalogChanged], exports: [RealtimeGateway, CatalogChanged] })
export class RealtimeModule {}
