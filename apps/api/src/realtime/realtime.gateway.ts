import { CallHandler, ExecutionContext, Global, Injectable, Logger, Module, NestInterceptor } from '@nestjs/common';
import { tap } from 'rxjs';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { AuthUser } from '../common/auth-user';

/**
 * Kabar realtime antar perangkat satu outlet (kasir, dapur, pemilik).
 * Server hanya mengirim "ada yang berubah" (orders, tables, notif, stock); tiap layar lalu memuat ulang datanya.
 * Kalau koneksi putus, layar tetap memuat ulang berkala (polling) sebagai cadangan.
 */
export type RtTopic = 'orders' | 'tables' | 'notif' | 'stock' | 'catalog' | 'ingredients' | 'kitchen-settings' | 'shift';

@Injectable()
@WebSocketGateway({ path: '/api/socket.io', cors: { origin: process.env.CORS_ORIGIN?.split(',') ?? false } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;
  private log = new Logger('Realtime');

  constructor(private jwt: JwtService) {}

  async handleConnection(client: Socket) {
    const token = String(client.handshake.auth?.token ?? '');
    try {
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
      for (const t of topics) this.server.to(`outlet:${outletId}`).emit('changed', { topic: t, at: Date.now() });
    } catch (e) {
      this.log.warn(`gagal kirim kabar: ${(e as Error).message}`);
    }
  }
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
