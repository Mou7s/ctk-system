-- 客户样品进度表（tk_sample_progress）升级与多轮流程履历表（tk_sample_progress_round）
-- 说明：本文件仅包含 DDL，不含任何 DML；使用 information_schema 检查列/索引实现 MySQL 8.0 幂等执行。

-- 1. tk_sample_progress 新增字段（向后兼容，保留全部既有列）
SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'sample_no');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN sample_no VARCHAR(40) DEFAULT NULL COMMENT ''样品单号（SMP-YYYYMMDD-XXXX / 历史 SMP-L-XXXXXX）'' AFTER id', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'sample_source');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN sample_source VARCHAR(16) DEFAULT NULL COMMENT ''样品来源：inhouse=自产，outsource=外协'' AFTER sample_no', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'customer_code');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN customer_code VARCHAR(64) DEFAULT NULL COMMENT ''客户编号（受限脱敏）'' AFTER city', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'other_spec');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN other_spec VARCHAR(500) DEFAULT NULL COMMENT ''其他规格要求'' AFTER package_name', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'supplier_part_no');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN supplier_part_no VARCHAR(255) DEFAULT NULL COMMENT ''供应商型号（仅采购/跟单/质检/全权限可见）'' AFTER supplier_code', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'batch_no');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN batch_no VARCHAR(100) DEFAULT NULL COMMENT ''批次号'' AFTER wafer_factory_code', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'datasheet_name');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN datasheet_name VARCHAR(255) DEFAULT NULL COMMENT ''原始规格书文件名（受限脱敏）'' AFTER datasheet', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'datasheet_path');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN datasheet_path VARCHAR(500) DEFAULT NULL COMMENT ''原始规格书私有存储路径（受限脱敏）'' AFTER datasheet_name', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'datasheet_sanitized_name');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN datasheet_sanitized_name VARCHAR(255) DEFAULT NULL COMMENT ''脱敏规格书文件名'' AFTER datasheet_path', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'datasheet_sanitized_path');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN datasheet_sanitized_path VARCHAR(500) DEFAULT NULL COMMENT ''脱敏规格书私有存储路径'' AFTER datasheet_sanitized_name', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'expected_delivery_date');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN expected_delivery_date DATE DEFAULT NULL COMMENT ''预计交期日（表格3/4）'' AFTER actual_delivery_date', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'on_time_status');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN on_time_status VARCHAR(32) DEFAULT NULL COMMENT ''准时状态：on_time/overdue_1_5/overdue_5_20/overdue_20_30/overdue_30_plus'' AFTER expected_delivery_date', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'req_appearance');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN req_appearance VARCHAR(8) DEFAULT NULL COMMENT ''必检项-外观：YES/NO'' AFTER on_time_status', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'req_chip_size');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN req_chip_size VARCHAR(8) DEFAULT NULL COMMENT ''必检项-芯片尺寸：YES/NO'' AFTER req_appearance', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'req_electrical');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN req_electrical VARCHAR(8) DEFAULT NULL COMMENT ''必检项-电性：YES/NO'' AFTER req_chip_size', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'req_avalanche');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN req_avalanche VARCHAR(8) DEFAULT NULL COMMENT ''必检项-雪崩：YES/NO'' AFTER req_electrical', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'req_other');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN req_other VARCHAR(255) DEFAULT NULL COMMENT ''检测要求-其他'' AFTER req_avalanche', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'res_appearance');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN res_appearance VARCHAR(16) DEFAULT NULL COMMENT ''检测结果-外观：Approval/NG/NA'' AFTER req_other', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'res_chip_size');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN res_chip_size VARCHAR(100) DEFAULT NULL COMMENT ''检测结果-芯片尺寸'' AFTER res_appearance', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'res_electrical');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN res_electrical VARCHAR(16) DEFAULT NULL COMMENT ''检测结果-电性：Approval/NG/NA'' AFTER res_chip_size', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'res_avalanche');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN res_avalanche VARCHAR(16) DEFAULT NULL COMMENT ''检测结果-雪崩：Approval/NG/NA'' AFTER res_electrical', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'res_other');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN res_other VARCHAR(500) DEFAULT NULL COMMENT ''检测结果-其他'' AFTER res_avalanche', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'overall_result');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN overall_result VARCHAR(16) DEFAULT NULL COMMENT ''综合检测结果：Pass/NG'' AFTER res_other', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'qc_report_name');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN qc_report_name VARCHAR(255) DEFAULT NULL COMMENT ''质检报告文件名'' AFTER overall_result', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'qc_report_path');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN qc_report_path VARCHAR(500) DEFAULT NULL COMMENT ''质检报告私有存储路径'' AFTER qc_report_name', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'workflow_stage');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN workflow_stage VARCHAR(32) NOT NULL DEFAULT ''sales_draft'' COMMENT ''流程阶段：sales_draft/pending_purchase/pending_merch/pending_qc/rework/done/cancelled'' AFTER qc_report_path', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND COLUMN_NAME = 'round_no');
SET @sp_sql := IF(@sp_col = 0, 'ALTER TABLE tk_sample_progress ADD COLUMN round_no INT NOT NULL DEFAULT 1 COMMENT ''当前流程轮次（NG返工递增）'' AFTER workflow_stage', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. 索引（唯一样品单号、流程阶段、来源、准时状态）
SET @sp_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND INDEX_NAME = 'uk_tk_sample_progress_sample_no');
SET @sp_sql := IF(@sp_idx = 0, 'ALTER TABLE tk_sample_progress ADD UNIQUE KEY uk_tk_sample_progress_sample_no (sample_no)', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND INDEX_NAME = 'idx_tk_sample_progress_workflow_stage');
SET @sp_sql := IF(@sp_idx = 0, 'ALTER TABLE tk_sample_progress ADD KEY idx_tk_sample_progress_workflow_stage (workflow_stage)', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND INDEX_NAME = 'idx_tk_sample_progress_sample_source');
SET @sp_sql := IF(@sp_idx = 0, 'ALTER TABLE tk_sample_progress ADD KEY idx_tk_sample_progress_sample_source (sample_source)', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sp_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tk_sample_progress' AND INDEX_NAME = 'idx_tk_sample_progress_on_time_status');
SET @sp_sql := IF(@sp_idx = 0, 'ALTER TABLE tk_sample_progress ADD KEY idx_tk_sample_progress_on_time_status (on_time_status)', 'SELECT 1');
PREPARE stmt FROM @sp_sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. 样品流程多轮流转履历表
CREATE TABLE IF NOT EXISTS tk_sample_progress_round (
    id            BIGINT        NOT NULL AUTO_INCREMENT,
    sample_id     BIGINT        NOT NULL COMMENT 'tk_sample_progress.id',
    round_no      INT           NOT NULL DEFAULT 1 COMMENT '轮次',
    action        VARCHAR(32)   NOT NULL COMMENT 'submit/purchase_submit/merch_submit/qc_submit/rework/cancel',
    from_stage    VARCHAR(32)   NOT NULL COMMENT '流转前阶段',
    to_stage      VARCHAR(32)   NOT NULL COMMENT '流转后阶段',
    actor_id      BIGINT        DEFAULT NULL COMMENT '操作人ID',
    actor_name    VARCHAR(100)  DEFAULT NULL COMMENT '操作人姓名',
    actor_role    VARCHAR(32)   DEFAULT NULL COMMENT '操作角色标识',
    snapshot_json JSON          DEFAULT NULL COMMENT '本步提交后的字段快照（输出时按调用方权限脱敏）',
    remark        VARCHAR(1000) DEFAULT NULL COMMENT '备注/返工原因',
    created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_tk_sample_round_sample_round (sample_id, round_no),
    KEY idx_tk_sample_round_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='客户样品进度流程轮次履历';
