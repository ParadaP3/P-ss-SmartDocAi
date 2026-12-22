-- 0004: แก้ CHECK ของ SystemSettings.SettingValue
-- ISJSON บน SQL Server 2019 คืน 1 เฉพาะ object/array ค่าเดี่ยวอย่าง 20, true, "th" จึงถูกปฏิเสธ
-- เงื่อนไขใหม่: ต้องเป็น JSON ค่าเดียว (scalar, array หรือ object)
--   ห่อเป็น array  [v]      -> ต้องเป็น JSON ถูกต้อง (กัน abc)
--   ห่อเป็น object {"v":v}  -> ต้องเป็น JSON ถูกต้อง (กัน '' และหลายค่า เช่น 1,2)
-- สองแบบผ่านพร้อมกันได้เมื่อเป็นค่าเดียวเท่านั้น: หลายค่าแบบ 1,2 ผิดใน object, แบบ 1,"k":2 ผิดใน array

ALTER TABLE dbo.SystemSettings DROP CONSTRAINT CK_SystemSettings_Json;

ALTER TABLE dbo.SystemSettings WITH CHECK ADD CONSTRAINT CK_SystemSettings_Json CHECK (
    ISJSON(CONCAT(N'[', SettingValue, N']')) = 1
    AND ISJSON(CONCAT(N'{"v":', SettingValue, N'}')) = 1
);
