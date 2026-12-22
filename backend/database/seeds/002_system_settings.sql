-- ค่าเริ่มต้นของ SystemSettings (DB_SCHEMA.md ข้อ 9)
-- เพิ่มเฉพาะ key ที่ยังไม่มี ไม่ทับค่าที่ Admin แก้แล้ว ยกเว้น approval.approverRoles ที่แก้ผ่านหน้าเว็บไม่ได้
-- ไม่มี sap.* และ ai.* เพราะค่าเหล่านั้นอยู่ใน .env เท่านั้น (Q-5)
MERGE dbo.SystemSettings AS t
USING (VALUES
    ('general.companyName',                N'"PASS Demo Company"'),
    ('general.defaultLanguage',            N'"th"'),
    ('general.timezone',                   N'"Asia/Bangkok"'),
    ('document.maxFileSizeMb',             N'20'),
    ('document.allowedFileTypes',          N'["PDF","JPG","JPEG","PNG"]'),
    ('document.defaultWarehouse',          N'"WH01"'),
    ('document.defaultVatGroup',           N'"S07"'),
    ('approval.approvalEnabled',           N'true'),
    ('approval.amountThreshold',           N'0'),
    ('approval.approverRoles',             N'["APPROVER"]'),
    ('retry.maxRetryCount',                N'3'),
    ('retry.retryIntervalSec',             N'300'),
    ('notification.emailEnabled',          N'false'),
    ('notification.notifyOnError',         N'true'),
    ('notification.notifyOnPendingApproval', N'true')
) AS s (SettingKey, SettingValue)
ON t.SettingKey = s.SettingKey
WHEN MATCHED AND s.SettingKey = 'approval.approverRoles' AND t.SettingValue <> s.SettingValue THEN
    UPDATE SET SettingValue = s.SettingValue, UpdatedBy = 'system', UpdatedAt = SYSUTCDATETIME()
WHEN NOT MATCHED BY TARGET THEN
    INSERT (SettingKey, SettingValue, UpdatedBy) VALUES (s.SettingKey, s.SettingValue, 'system');
