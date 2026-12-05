-- AlterTable
ALTER TABLE `AdminActivityLog` MODIFY `action` ENUM('DOCTOR_APPROVED', 'DOCTOR_REJECTED', 'DOCTOR_SUSPENDED', 'DOCTOR_REACTIVATED', 'DOCUMENT_REVIEWED', 'CONVERSATION_VIEWED', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_UPDATED', 'OTHER') NOT NULL;

-- CreateTable
CREATE TABLE `SupportTicket` (
    `id` VARCHAR(36) NOT NULL,
    `ticketRef` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(36) NOT NULL,
    `userRole` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NOT NULL,
    `category` ENUM('ACCOUNT_LOGIN', 'EMAIL_VERIFICATION', 'DOCTOR_VERIFICATION', 'APPOINTMENT', 'PAYMENT', 'PROFILE_DOCUMENTS', 'TECHNICAL', 'OTHER') NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `lastMessageAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastMessagePreview` VARCHAR(160) NULL,
    `userLastReadAt` DATETIME(3) NULL,
    `adminLastReadAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SupportTicket_ticketRef_key`(`ticketRef`),
    INDEX `SupportTicket_userId_lastMessageAt_idx`(`userId`, `lastMessageAt`),
    INDEX `SupportTicket_status_lastMessageAt_idx`(`status`, `lastMessageAt`),
    INDEX `SupportTicket_category_status_idx`(`category`, `status`),
    INDEX `SupportTicket_lastMessageAt_idx`(`lastMessageAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupportMessage` (
    `id` VARCHAR(36) NOT NULL,
    `ticketId` VARCHAR(36) NOT NULL,
    `senderUserId` VARCHAR(36) NOT NULL,
    `senderRole` ENUM('PATIENT', 'DOCTOR', 'ADMIN') NOT NULL,
    `body` TEXT NOT NULL,
    `clientMessageId` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SupportMessage_ticketId_createdAt_idx`(`ticketId`, `createdAt`),
    INDEX `SupportMessage_senderUserId_createdAt_idx`(`senderUserId`, `createdAt`),
    UNIQUE INDEX `SupportMessage_ticketId_clientMessageId_key`(`ticketId`, `clientMessageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `SupportTicket`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportMessage` ADD CONSTRAINT `SupportMessage_senderUserId_fkey` FOREIGN KEY (`senderUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
