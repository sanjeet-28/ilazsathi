-- AlterTable
ALTER TABLE `DoctorProfile`
    ADD COLUMN `clinicContactPhone` VARCHAR(25) NULL;

-- CreateTable
CREATE TABLE `DoctorClinicPhoto` (
    `id` VARCHAR(36) NOT NULL,
    `doctorId` VARCHAR(36) NOT NULL,
    `originalFilename` VARCHAR(255) NOT NULL,
    `storageKey` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `fileSizeBytes` INTEGER UNSIGNED NOT NULL,
    `sortOrder` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DoctorClinicPhoto_storageKey_key`(`storageKey`),
    INDEX `DoctorClinicPhoto_doctorId_sortOrder_createdAt_idx`(`doctorId`, `sortOrder`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DoctorClinicPhoto`
    ADD CONSTRAINT `DoctorClinicPhoto_doctorId_fkey`
    FOREIGN KEY (`doctorId`) REFERENCES `DoctorProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Ensure "Others" specialization exists without altering existing specializations
INSERT INTO `Specialization` (`id`, `name`, `slug`, `isActive`, `createdAt`, `updatedAt`)
VALUES (UUID(), 'Others', 'others', true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `name` = 'Others', `isActive` = true, `updatedAt` = CURRENT_TIMESTAMP(3);
