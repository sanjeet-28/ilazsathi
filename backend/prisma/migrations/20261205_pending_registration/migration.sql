-- CreateTable
CREATE TABLE `PendingRegistration` (
    `id` VARCHAR(36) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `role` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NOT NULL,
    `payload` JSON NOT NULL,
    `tokenHash` VARCHAR(255) NOT NULL,
    `stagedPhotoStorageKey` VARCHAR(255) NULL,
    `stagedPhotoMimeType` VARCHAR(100) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `consumedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PendingRegistration_email_key`(`email`),
    UNIQUE INDEX `PendingRegistration_tokenHash_key`(`tokenHash`),
    UNIQUE INDEX `PendingRegistration_stagedPhotoStorageKey_key`(`stagedPhotoStorageKey`),
    INDEX `PendingRegistration_expiresAt_idx`(`expiresAt`),
    INDEX `PendingRegistration_consumedAt_expiresAt_idx`(`consumedAt`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
