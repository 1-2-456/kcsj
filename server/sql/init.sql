-- ============================================================
-- 偏爱心动轨迹 —— 数据库初始化脚本
-- 使用方式（在本地 MySQL 中执行一次）：
--   mysql -u root -p < server/sql/init.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS `love_game_db`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `love_game_db`;

-- 用户表
CREATE TABLE IF NOT EXISTS `users` (
  `user_id` INT NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `username` VARCHAR(30) NOT NULL COMMENT '登录用户名（2-20位）',
  `password` VARCHAR(32) NOT NULL COMMENT 'MD5 加密后的密码',
  `player_name` VARCHAR(20) DEFAULT NULL COMMENT '游戏角色名',
  `gender` TINYINT DEFAULT NULL COMMENT '游戏角色性别：0 男 / 1 女',
  `avatar_style` VARCHAR(20) DEFAULT NULL COMMENT '游戏角色头像样式',
  `avatar` VARCHAR(255) DEFAULT NULL COMMENT '上传头像文件路径',
  `register_time` DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  `last_login_time` DATETIME DEFAULT NULL COMMENT '最近登录时间',
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '用户账号表';

-- 游戏存档表
CREATE TABLE IF NOT EXISTS `game_saves` (
  `save_id` INT NOT NULL AUTO_INCREMENT COMMENT '存档ID',
  `user_id` INT NOT NULL COMMENT '所属用户ID',
  `save_slot` TINYINT NOT NULL COMMENT '存档位：1-3 手动，0 自动',
  `current_node` VARCHAR(50) NOT NULL COMMENT '当前剧情节点',
  `favor_data` JSON DEFAULT NULL COMMENT '好感度数据',
  `unlocked_endings` JSON DEFAULT NULL COMMENT '已解锁结局ID数组',
  `unlocked_diaries` JSON DEFAULT NULL COMMENT '已解锁心动日记ID数组',
  `game_progress` VARCHAR(50) DEFAULT NULL COMMENT '进度附加信息（如存档时间戳）',
  `snapshot_json` JSON NULL COMMENT '完整存档快照，schema_version=1',
  `is_auto` TINYINT DEFAULT 0 COMMENT '是否自动存档：0 否 / 1 是',
  `create_time` DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`save_id`),
  UNIQUE KEY `uk_user_slot` (`user_id`, `save_slot`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `chk_save_slot` CHECK (`save_slot` BETWEEN 0 AND 3)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '游戏存档表';

-- 注：正式库 love_game_db 的 game_saves 额外存在外键 game_saves_ibfk_1
--     (user_id -> users.user_id, ON DELETE CASCADE)，本脚本未包含。
--     按本脚本重建正式库时请手动补该外键，以保持级联删除行为。

-- 结局解锁记录表
CREATE TABLE IF NOT EXISTS `ending_records` (
  `record_id` INT NOT NULL AUTO_INCREMENT COMMENT '记录ID',
  `user_id` INT NOT NULL COMMENT '所属用户ID',
  `ending_id` VARCHAR(50) NOT NULL COMMENT '结局ID',
  `ending_name` VARCHAR(50) NOT NULL COMMENT '结局名称',
  `ending_type` VARCHAR(20) DEFAULT NULL COMMENT '结局类型：HE / BE / PERFECT',
  `unlock_time` DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '解锁时间',
  PRIMARY KEY (`record_id`),
  UNIQUE KEY `uk_user_ending` (`user_id`, `ending_id`),
  KEY `idx_user_id` (`user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '结局解锁记录表';
