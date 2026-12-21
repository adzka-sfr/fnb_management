-- Tahap 3: kelebihan bayar non-tunai, member & poin, pesan dari meja (QR), layar pelanggan

-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `tip` INTEGER NOT NULL DEFAULT 0,
    MODIFY `method` ENUM('CASH', 'DEBIT', 'CREDIT', 'TRANSFER', 'QRIS', 'OTHER', 'POINTS') NOT NULL;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `memberId` CHAR(36) NULL,
    ADD COLUMN `pointsEarned` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `pointsUsed` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `source` VARCHAR(10) NOT NULL DEFAULT 'POS';

-- AlterTable
ALTER TABLE `DiningTable` ADD COLUMN `qrToken` VARCHAR(40) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `DiningTable_qrToken_key` ON `DiningTable`(`qrToken`);

-- CreateTable
CREATE TABLE `Member` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `email` VARCHAR(190) NULL,
    `birthday` DATE NULL,
    `note` VARCHAR(255) NULL,
    `points` INTEGER NOT NULL DEFAULT 0,
    `totalSpent` INTEGER NOT NULL DEFAULT 0,
    `visits` INTEGER NOT NULL DEFAULT 0,
    `lastVisit` DATETIME(3) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Member_tenantId_name_idx`(`tenantId`, `name`),
    UNIQUE INDEX `Member_tenantId_phone_key`(`tenantId`, `phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TableRequest` (
    `id` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `tableId` CHAR(36) NOT NULL,
    `tableName` VARCHAR(10) NOT NULL,
    `type` VARCHAR(10) NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'NEW',
    `guestName` VARCHAR(60) NULL,
    `note` VARCHAR(255) NULL,
    `items` JSON NULL,
    `total` INTEGER NULL,
    `method` VARCHAR(10) NULL,
    `imageUrl` VARCHAR(255) NULL,
    `orderId` CHAR(36) NULL,
    `handledById` CHAR(36) NULL,
    `handledByName` VARCHAR(120) NULL,
    `handledAt` DATETIME(3) NULL,
    `reason` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TableRequest_outletId_status_createdAt_idx`(`outletId`, `status`, `createdAt`),
    INDEX `TableRequest_tableId_createdAt_idx`(`tableId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerDisplay` (
    `id` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `token` VARCHAR(40) NOT NULL,
    `createdById` CHAR(36) NOT NULL,
    `lastSeenAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CustomerDisplay_token_key`(`token`),
    INDEX `CustomerDisplay_outletId_idx`(`outletId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Order_memberId_idx` ON `Order`(`memberId`);

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `Member`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
