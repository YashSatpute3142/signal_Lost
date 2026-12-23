-- AlterTable
ALTER TABLE `GameRoom` ADD COLUMN `difficulty` ENUM('EASY', 'HARD', 'DEATH') NOT NULL DEFAULT 'EASY';
