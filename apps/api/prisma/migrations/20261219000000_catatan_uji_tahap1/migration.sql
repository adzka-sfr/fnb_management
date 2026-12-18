-- AlterTable
ALTER TABLE `User` MODIFY `role` ENUM('SUPER_ADMIN', 'OWNER', 'CASHIER', 'KITCHEN') NOT NULL;

-- AlterTable
-- Favorit diganti Signature (data lama tetap dipakai). CHANGE dipakai supaya jalan di MariaDB 10.4 (XAMPP).
ALTER TABLE `Product` CHANGE `isFavorite` `isSignature` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `stock` INTEGER NULL;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `kitchenDoneAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `Device` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `activationCode` VARCHAR(40) NULL,
    `codeExpiresAt` DATETIME(3) NULL,
    `activatedAt` DATETIME(3) NULL,
    `lastSeenAt` DATETIME(3) NULL,
    `userAgent` VARCHAR(255) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Device_activationCode_key`(`activationCode`),
    INDEX `Device_outletId_idx`(`outletId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Device` ADD CONSTRAINT `Device_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Device` ADD CONSTRAINT `Device_outletId_fkey` FOREIGN KEY (`outletId`) REFERENCES `Outlet`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

