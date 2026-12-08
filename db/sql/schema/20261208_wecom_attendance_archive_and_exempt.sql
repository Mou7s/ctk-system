-- 1. 为 tk_wecom_attendance_profile 新增免打卡标记列 is_exempt（幂等执行）
SET @has_is_exempt_col := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'tk_wecom_attendance_profile'
    AND COLUMN_NAME = 'is_exempt'
);
SET @sql_add_is_exempt_col := IF(
  @has_is_exempt_col = 0,
  'ALTER TABLE tk_wecom_attendance_profile ADD COLUMN is_exempt TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''是否免打卡(1=免打卡满勤)'' AFTER finance_group',
  'SELECT 1'
);
PREPARE stmt_add_is_exempt_col FROM @sql_add_is_exempt_col;
EXECUTE stmt_add_is_exempt_col;
DEALLOCATE PREPARE stmt_add_is_exempt_col;

-- 2. 企业微信考勤日汇总归档表（按人按日永久留存，防止员工离职被企微删除后丢失历史考勤）
CREATE TABLE IF NOT EXISTS tk_wecom_attendance_daily_archive (
  userid VARCHAR(64) NOT NULL COMMENT '企业微信 UserID',
  work_date DATE NOT NULL COMMENT '考勤日期（Asia/Shanghai）',
  groupid INT NOT NULL DEFAULT 0 COMMENT '企业微信考勤规则组 ID',
  group_name VARCHAR(128) NOT NULL DEFAULT '' COMMENT '企业微信考勤规则组名称',
  employee_name VARCHAR(64) NOT NULL DEFAULT '' COMMENT '员工姓名',
  dept VARCHAR(255) NOT NULL DEFAULT '' COMMENT '所属部门',
  daydata_json LONGTEXT NOT NULL COMMENT '企业微信 getcheckin_daydata 原始日汇总 JSON',
  synced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '最近同步时间',
  PRIMARY KEY (userid, work_date),
  KEY idx_work_date (work_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='企业微信考勤日汇总归档（防离职删除丢失）';

-- 3. 企业微信原始打卡流水归档表（按人按打卡时间戳永久留存，支持跨月/离职追溯核算）
CREATE TABLE IF NOT EXISTS tk_wecom_attendance_punch_archive (
  userid VARCHAR(64) NOT NULL COMMENT '企业微信 UserID',
  checkin_time INT UNSIGNED NOT NULL COMMENT '实际打卡时间戳（Unix 秒）',
  work_date DATE NOT NULL COMMENT '打卡归属日期（Asia/Shanghai）',
  checkin_type VARCHAR(64) NOT NULL DEFAULT '' COMMENT '打卡类型（上班打卡/下班打卡/外出打卡等）',
  exception_type VARCHAR(64) NOT NULL DEFAULT '' COMMENT '异常类型（时间异常等）',
  sch_checkin_time INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '应打卡时间戳（Unix 秒）',
  group_name VARCHAR(128) NOT NULL DEFAULT '' COMMENT '打卡规则组名称',
  notes VARCHAR(500) NOT NULL DEFAULT '' COMMENT '打卡备注',
  synced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '最近同步时间',
  PRIMARY KEY (userid, checkin_time),
  KEY idx_work_date (work_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='企业微信原始打卡流水归档（防离职删除丢失）';
