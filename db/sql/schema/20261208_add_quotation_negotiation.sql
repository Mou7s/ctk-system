-- 外贸报价单二轮/多轮议价支持：
-- 1. tk_quotation 增加 parent_id / parent_quote_no / quote_round，用于关联首轮/上一轮原单与轮次；
-- 2. tk_quotation_line 增加 prev_final_price_rmb（上次终审价参考）与 customer_target_price_rmb（客户目标价）。
-- 幂等：使用 information_schema 检查列是否存在，可重复执行。

SET @has_parent_id := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'parent_id'
);
SET @sql := IF(
    @has_parent_id = 0,
    'ALTER TABLE tk_quotation ADD COLUMN parent_id BIGINT DEFAULT NULL COMMENT ''来源报价单ID（议价关联原单）'' AFTER quote_no',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_parent_quote_no := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'parent_quote_no'
);
SET @sql := IF(
    @has_parent_quote_no = 0,
    'ALTER TABLE tk_quotation ADD COLUMN parent_quote_no VARCHAR(64) DEFAULT NULL COMMENT ''来源报价单号'' AFTER parent_id',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_quote_round := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation'
      AND COLUMN_NAME = 'quote_round'
);
SET @sql := IF(
    @has_quote_round = 0,
    'ALTER TABLE tk_quotation ADD COLUMN quote_round INT NOT NULL DEFAULT 1 COMMENT ''报价轮次（1=首轮，2=二次议价）'' AFTER parent_quote_no',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_prev_final_price_rmb := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation_line'
      AND COLUMN_NAME = 'prev_final_price_rmb'
);
SET @sql := IF(
    @has_prev_final_price_rmb = 0,
    'ALTER TABLE tk_quotation_line ADD COLUMN prev_final_price_rmb DECIMAL(14,4) DEFAULT NULL COMMENT ''上一轮终审单价（RMB/千只，议价参考）'' AFTER original_price_rmb',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_customer_target_price_rmb := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tk_quotation_line'
      AND COLUMN_NAME = 'customer_target_price_rmb'
);
SET @sql := IF(
    @has_customer_target_price_rmb = 0,
    'ALTER TABLE tk_quotation_line ADD COLUMN customer_target_price_rmb DECIMAL(14,4) DEFAULT NULL COMMENT ''客户目标价（RMB/千只）'' AFTER prev_final_price_rmb',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
