-- Roles 4 ตัว (PROJECT_CONTEXT ข้อ 10) รันซ้ำได้ ชื่อ role ปรับตามค่าล่าสุดเสมอ
MERGE dbo.Roles AS t
USING (VALUES
    (CAST(1 AS tinyint), 'SALES',    N'Sales'),
    (CAST(2 AS tinyint), 'REVIEWER', N'Reviewer'),
    (CAST(3 AS tinyint), 'APPROVER', N'Approver'),
    (CAST(4 AS tinyint), 'ADMIN',    N'Admin')
) AS s (RoleId, RoleCode, RoleName)
ON t.RoleId = s.RoleId
WHEN MATCHED AND (t.RoleCode <> s.RoleCode OR t.RoleName <> s.RoleName) THEN
    UPDATE SET RoleCode = s.RoleCode, RoleName = s.RoleName
WHEN NOT MATCHED BY TARGET THEN
    INSERT (RoleId, RoleCode, RoleName) VALUES (s.RoleId, s.RoleCode, s.RoleName);
