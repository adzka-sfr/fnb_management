-- AlterTable
ALTER TABLE `User` ADD COLUMN `idleMinutes` INTEGER NULL;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `tableReleasedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `DiningTable` ADD COLUMN `h` INTEGER NULL,
    ADD COLUMN `rotation` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `shape` VARCHAR(10) NOT NULL DEFAULT 'rect',
    ADD COLUMN `w` INTEGER NULL,
    ADD COLUMN `x` INTEGER NULL,
    ADD COLUMN `y` INTEGER NULL;

-- AlterTable
ALTER TABLE `Device` ADD COLUMN `staffIds` JSON NULL;

-- CreateTable
CREATE TABLE `FloorObject` (
    `id` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `area` VARCHAR(40) NOT NULL DEFAULT '',
    `type` VARCHAR(20) NOT NULL,
    `x` INTEGER NOT NULL,
    `y` INTEGER NOT NULL,
    `w` INTEGER NOT NULL,
    `h` INTEGER NOT NULL,
    `rotation` INTEGER NOT NULL DEFAULT 0,
    `label` VARCHAR(60) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FloorObject_outletId_area_idx`(`outletId`, `area`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Ingredient` (
    `id` CHAR(36) NOT NULL,
    `outletId` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `unit` VARCHAR(20) NOT NULL,
    `stock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `lowStockAt` DECIMAL(14, 3) NULL,
    `note` VARCHAR(255) NULL,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Ingredient_outletId_idx`(`outletId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IngredientMove` (
    `id` CHAR(36) NOT NULL,
    `ingredientId` CHAR(36) NOT NULL,
    `type` ENUM('IN', 'OUT', 'WASTE', 'ADJUST') NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `stockAfter` DECIMAL(14, 3) NOT NULL,
    `note` VARCHAR(255) NULL,
    `userId` CHAR(36) NOT NULL,
    `userName` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `IngredientMove_ingredientId_createdAt_idx`(`ingredientId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `FloorObject` ADD CONSTRAINT `FloorObject_outletId_fkey` FOREIGN KEY (`outletId`) REFERENCES `Outlet`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Ingredient` ADD CONSTRAINT `Ingredient_outletId_fkey` FOREIGN KEY (`outletId`) REFERENCES `Outlet`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IngredientMove` ADD CONSTRAINT `IngredientMove_ingredientId_fkey` FOREIGN KEY (`ingredientId`) REFERENCES `Ingredient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

