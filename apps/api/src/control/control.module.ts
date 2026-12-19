import { Global, Module } from '@nestjs/common';
import { ApprovalService, AuditService } from './approval.service';
import { ShiftsController } from './shifts.controller';
import { AuditController } from './audit.controller';

/** Persetujuan manajer, jejak aktivitas, dan kas & shift. */
@Global()
@Module({ controllers: [ShiftsController, AuditController], providers: [ApprovalService, AuditService], exports: [ApprovalService, AuditService] })
export class ControlModule {}
