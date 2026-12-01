-- 为 tk_it_asset 新增打印控制状态列 print_control_status（仅由绿盾同步维护，前端纯只读）
-- 枚举值：restricted(禁用网络打印) / allowed(允许打印) / unmanaged(未纳管) / unknown(未同步)
-- 幂等执行：列和索引已存在时自动跳过

SET @has_print_control_col := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'tk_it_asset'
    AND COLUMN_NAME = 'print_control_status'
);
SET @sql_add_print_col := IF(
  @has_print_control_col = 0,
  'ALTER TABLE tk_it_asset ADD COLUMN print_control_status VARCHAR(32) NOT NULL DEFAULT ''unknown'' COMMENT ''打印控制状态：restricted/allowed/unmanaged/unknown'' AFTER usb_control_status',
  'SELECT 1'
);
PREPARE stmt_add_print_col FROM @sql_add_print_col;
EXECUTE stmt_add_print_col;
DEALLOCATE PREPARE stmt_add_print_col;

SET @has_print_control_idx := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'tk_it_asset'
    AND INDEX_NAME = 'idx_tk_it_asset_print_control'
);
SET @sql_add_print_idx := IF(
  @has_print_control_idx = 0,
  'ALTER TABLE tk_it_asset ADD KEY idx_tk_it_asset_print_control (print_control_status)',
  'SELECT 1'
);
PREPARE stmt_add_print_idx FROM @sql_add_print_idx;
EXECUTE stmt_add_print_idx;
DEALLOCATE PREPARE stmt_add_print_idx;
