-- AlterTable
ALTER TABLE `Outlet` ADD COLUMN `requireShift` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `roundMode` VARCHAR(10) NOT NULL DEFAULT 'nearest',
    ADD COLUMN `roundTo` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `serviceRate` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `User` MODIFY `role` ENUM('SUPER_ADMIN', 'OWNER', 'CASHIER', 'KITCHEN', 'MANAGER', 'WAITER', 'WAREHOUSE') NOT NULL;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `discount` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `discountNote` VARCHAR(120) NULL,
    ADD COLUMN `rounding` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `service` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `serviceRate` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `shiftId` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `ref` VARCHAR(60) NULL,
    ADD COLUMN `shiftId` CHAR(36) NULL,
    ADD COLUMN `userId` CHAR(36) NULL,
    MODIFY `method` ENUM('CASH', 'DEBIT', 'CREDIT', 'TRANSFER', 'QRIS', 'OTHER') NOT NULL;

-- CreateTable
CREATE TABLE `CashShift` (
    `id` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `openedById` CHAR(36) NOT NULL,
    `openedByName` VARCHAR(120) NOT NULL,
    `openedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `openingCash` INTEGER NOT NULL,
    `closedById` CHAR(36) NULL,
    `closedByName` VARCHAR(120) NULL,
    `closedAt` DATETIME(3) NULL,
    `expectedCash` INTEGER NULL,
    `countedCash` INTEGER NULL,
    `note` VARCHAR(255) NULL,

    INDEX `CashShift_outletId_openedAt_idx`(`outletId`, `openedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CashMove` (
    `id` CHAR(36) NOT NULL,
    `shiftId` CHAR(36) NOT NULL,
    `type` ENUM('IN', 'OUT') NOT NULL,
    `amount` INTEGER NOT NULL,
    `note` VARCHAR(255) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `userName` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CashMove_shiftId_idx`(`shiftId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NULL,
    `userId` CHAR(36) NOT NULL,
    `userName` VARCHAR(120) NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `entity` VARCHAR(30) NULL,
    `entityId` CHAR(36) NULL,
    `summary` VARCHAR(255) NOT NULL,
    `detail` JSON NULL,
    `approvedById` CHAR(36) NULL,
    `approvedByName` VARCHAR(120) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `AuditLog_outletId_createdAt_idx`(`outletId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CashShift` ADD CONSTRAINT `CashShift_outletId_fkey` FOREIGN KEY (`outletId`) REFERENCES `Outlet`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashMove` ADD CONSTRAINT `CashMove_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `CashShift`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

