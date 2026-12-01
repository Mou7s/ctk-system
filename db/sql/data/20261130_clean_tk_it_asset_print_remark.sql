-- 精准清理 tk_it_asset.remark 中历史手写/导入的绿盾打印限制文案（已迁移至独立只读列 print_control_status）
-- 严格避免误伤「共享标签与单据打印主机」等服务器用途备注；剥离后为空串时置 NULL；支持幂等重复执行

UPDATE tk_it_asset
SET remark = NULLIF(
  TRIM(
    BOTH ' ' FROM TRIM(
      BOTH '|' FROM TRIM(
        BOTH ';' FROM TRIM(
          BOTH '；' FROM REGEXP_REPLACE(
            REGEXP_REPLACE(
              remark,
              '限制打印机[（(]无法打印[）)][；;[:space:]]*',
              ''
            ),
            '[0-9]{4}-[0-9]{2}-[0-9]{2}[[:space:]]+绿盾已禁用网络打印[；;|[:space:]]*',
            ''
          )
        )
      )
    )
  ),
  ''
)
WHERE remark IS NOT NULL
  AND (
    remark LIKE '%绿盾已禁用网络打印%'
    OR remark LIKE '%限制打印机（无法打印）%'
    OR remark LIKE '%限制打印机(无法打印)%'
  );
