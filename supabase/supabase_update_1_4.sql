-- =====================================================================
--  CẬP NHẬT 1.4 – ĐỘI VIÊN SỐ (Supabase › SQL Editor › dán › Run)
--  Cần chạy sau 1.3. Chạy lại nhiều lần không sao.
--  Nhập TKB theo mẫu trường: tên giáo viên trên TKB, môn không chấm sổ TDTH.
-- =====================================================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS short_name VARCHAR(150);
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS graded BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE subjects SET graded = FALSE WHERE subject_name IN ('Sinh hoạt dưới cờ', 'Sinh hoạt lớp');
SELECT 'Cập nhật 1.4 xong' AS ket_qua;
