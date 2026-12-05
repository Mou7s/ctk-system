-- 外贸报价单新增第一关前置审核（四级审核：初审 → 二审 → 三审 → 终审；内贸保持三级不变）
-- 幂等：使用 information_schema 检查列是否存在，可重复执行。

SET @has_pre_reviewer_id := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'pre_reviewer_id'
);
SET @sql := IF(
    @has_pre_reviewer_id = 0,
    'ALTER TABLE tk_quotation ADD COLUMN pre_reviewer_id BIGINT DEFAULT NULL COMMENT ''前置审核人ID（外贸初审）'' AFTER line_count',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_pre_reviewer_name := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'pre_reviewer_name'
);
SET @sql := IF(
    @has_pre_reviewer_name = 0,
    'ALTER TABLE tk_quotation ADD COLUMN pre_reviewer_name VARCHAR(64) DEFAULT NULL COMMENT ''前置审核人姓名（外贸初审）'' AFTER pre_reviewer_id',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_pre_review_time := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'pre_review_time'
);
SET @sql := IF(
    @has_pre_review_time = 0,
    'ALTER TABLE tk_quotation ADD COLUMN pre_review_time DATETIME DEFAULT NULL COMMENT ''前置审核时间（外贸初审）'' AFTER pre_reviewer_name',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_pre_comment := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'pre_comment'
);
SET @sql := IF(
    @has_pre_comment = 0,
    'ALTER TABLE tk_quotation ADD COLUMN pre_comment VARCHAR(2000) DEFAULT NULL COMMENT ''前置审核意见（外贸初审）'' AFTER pre_review_time',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
