-- AlterTable
ALTER TABLE `OrderItem` ADD COLUMN `batch` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `voidQty` INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX `Payment_shiftId_idx` ON `Payment`(`shiftId`);

