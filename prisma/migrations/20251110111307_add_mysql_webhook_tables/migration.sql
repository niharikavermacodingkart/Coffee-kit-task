-- AlterTable
ALTER TABLE `kitorder` ADD COLUMN `base_product` VARCHAR(255) NULL,
    ADD COLUMN `components_data` JSON NULL,
    ADD COLUMN `kit_name` VARCHAR(255) NULL,
    ADD COLUMN `total_quantity` INTEGER NULL;
