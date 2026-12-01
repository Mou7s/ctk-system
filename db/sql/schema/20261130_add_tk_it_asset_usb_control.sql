-- 为 tk_it_asset 新增 USB 控制状态列 usb_control_status（仅由绿盾同步维护，前端纯只读）
-- 枚举值：whitelist(白名单限制) / allowed(已放行) / unmanaged(未纳管) / unknown(未同步)
-- 幂等执行：列和索引已存在时自动跳过

SET @has_usb_control_col := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'tk_it_asset'
    AND COLUMN_NAME = 'usb_control_status'
);
SET @sql_add_usb_col := IF(
  @has_usb_control_col = 0,
  'ALTER TABLE tk_it_asset ADD COLUMN usb_control_status VARCHAR(32) NOT NULL DEFAULT ''unknown'' COMMENT ''USB控制状态：whitelist/allowed/unmanaged/unknown'' AFTER lvdun_id',
  'SELECT 1'
);
PREPARE stmt_add_usb_col FROM @sql_add_usb_col;
EXECUTE stmt_add_usb_col;
DEALLOCATE PREPARE stmt_add_usb_col;

SET @has_usb_control_idx := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'tk_it_asset'
    AND INDEX_NAME = 'idx_tk_it_asset_usb_control'
);
SET @sql_add_usb_idx := IF(
  @has_usb_control_idx = 0,
  'ALTER TABLE tk_it_asset ADD KEY idx_tk_it_asset_usb_control (usb_control_status)',
  'SELECT 1'
);
PREPARE stmt_add_usb_idx FROM @sql_add_usb_idx;
EXECUTE stmt_add_usb_idx;
DEALLOCATE PREPARE stmt_add_usb_idx;
