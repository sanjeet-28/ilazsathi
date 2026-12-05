-- AlterTable
ALTER TABLE `AdminActivityLog` MODIFY `action` ENUM('DOCTOR_APPROVED', 'DOCTOR_REJECTED', 'DOCTOR_SUSPENDED', 'DOCTOR_REACTIVATED', 'DOCUMENT_REVIEWED', 'CONVERSATION_VIEWED', 'OTHER') NOT NULL;

-- CreateTable
CREATE TABLE `Conversation` (
    `id` VARCHAR(36) NOT NULL,
    `patientId` VARCHAR(36) NOT NULL,
    `doctorId` VARCHAR(36) NOT NULL,
    `lastMessageAt` DATETIME(3) NULL,
    `lastMessagePreview` VARCHAR(160) NULL,
    `patientLastReadAt` DATETIME(3) NULL,
    `doctorLastReadAt` DATETIME(3) NULL,
    `blockedByRole` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NULL,
    `blockedReason` VARCHAR(500) NULL,
    `blockedAt` DATETIME(3) NULL,
    `reportedByRole` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NULL,
    `reportReason` VARCHAR(500) NULL,
    `reportedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Conversation_patientId_lastMessageAt_idx`(`patientId`, `lastMessageAt`),
    INDEX `Conversation_doctorId_lastMessageAt_idx`(`doctorId`, `lastMessageAt`),
    INDEX `Conversation_lastMessageAt_idx`(`lastMessageAt`),
    UNIQUE INDEX `Conversation_patientId_doctorId_key`(`patientId`, `doctorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Message` (
    `id` VARCHAR(36) NOT NULL,
    `conversationId` VARCHAR(36) NOT NULL,
    `senderUserId` VARCHAR(36) NOT NULL,
    `senderRole` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NOT NULL,
    `body` TEXT NOT NULL,
    `clientMessageId` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Message_conversationId_createdAt_idx`(`conversationId`, `createdAt`),
    INDEX `Message_senderUserId_createdAt_idx`(`senderUserId`, `createdAt`),
    UNIQUE INDEX `Message_conversationId_clientMessageId_key`(`conversationId`, `clientMessageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `PatientProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_doctorId_fkey` FOREIGN KEY (`doctorId`) REFERENCES `DoctorProfile`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Message` ADD CONSTRAINT `Message_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `Conversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Message` ADD CONSTRAINT `Message_senderUserId_fkey` FOREIGN KEY (`senderUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
