-- AlterTable
ALTER TABLE `PatientProfile`
    ADD COLUMN `profilePhotoStorageKey` VARCHAR(255) NULL,
    ADD COLUMN `profilePhotoMimeType` VARCHAR(100) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `PatientProfile_profilePhotoStorageKey_key` ON `PatientProfile`(`profilePhotoStorageKey`);

-- AlterTable
ALTER TABLE `DoctorProfile`
    ADD COLUMN `profilePhotoStorageKey` VARCHAR(255) NULL,
    ADD COLUMN `profilePhotoMimeType` VARCHAR(100) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `DoctorProfile_profilePhotoStorageKey_key` ON `DoctorProfile`(`profilePhotoStorageKey`);

-- CreateTable
CREATE TABLE `DoctorReview` (
    `id` VARCHAR(36) NOT NULL,
    `appointmentId` VARCHAR(36) NOT NULL,
    `patientId` VARCHAR(36) NOT NULL,
    `doctorId` VARCHAR(36) NOT NULL,
    `rating` TINYINT UNSIGNED NOT NULL,
    `feedback` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DoctorReview_appointmentId_key`(`appointmentId`),
    INDEX `DoctorReview_doctorId_createdAt_idx`(`doctorId`, `createdAt`),
    INDEX `DoctorReview_patientId_createdAt_idx`(`patientId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DoctorReview` ADD CONSTRAINT `DoctorReview_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `Appointment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DoctorReview` ADD CONSTRAINT `DoctorReview_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `PatientProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DoctorReview` ADD CONSTRAINT `DoctorReview_doctorId_fkey` FOREIGN KEY (`doctorId`) REFERENCES `DoctorProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
