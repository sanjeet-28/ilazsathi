-- AlterTable
ALTER TABLE `DoctorProfile`
    ADD COLUMN `practiceLatitude` DECIMAL(9, 6) NULL,
    ADD COLUMN `practiceLongitude` DECIMAL(9, 6) NULL;

-- CreateIndex
CREATE INDEX `DoctorProfile_status_practice_coords_idx` ON `DoctorProfile`(`verificationStatus`, `practiceLatitude`, `practiceLongitude`);
