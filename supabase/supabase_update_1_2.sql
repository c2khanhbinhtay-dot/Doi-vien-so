-- =====================================================================
--  CẬP NHẬT 1.2 – ĐỘI VIÊN SỐ (chạy 1 lần trong Supabase › SQL Editor)
--  Chạy lại nhiều lần cũng không sao. Không xóa dữ liệu đã có.
-- =====================================================================
-- 1) Tiêu chí: cờ "GVBM được ghi trong sổ TDTH"
ALTER TABLE criteria ADD COLUMN IF NOT EXISTS gvbm_can_record BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE criteria SET gvbm_can_record = TRUE
 WHERE code IN ('YT-03','YT-04','YT-05','YT-06','YT-14','CC-04','PH-01','PH-02','PH-03','PH-04') AND gvbm_can_record = FALSE;
-- 2) Mục III.6 theo xác nhận của nhà trường
UPDATE criteria SET name = 'Không bỏ áo vào trong quần, không đeo khăn quàng, thẻ học sinh',
                    note = 'Trừ 1 điểm/học sinh/lần; kể cả trong tiết học GVBM ghi sổ TDTH'
 WHERE code = 'YT-06';
-- 3) Cấu hình sổ TDTH: hệ số quy đổi và bước điểm chấm nhanh
INSERT INTO scoring_configs (config_key, config_value, effective_from)
SELECT 'tdth_he_so', '{"value":10,"note":"Điểm TDTH = trung bình × 10"}', DATE '2025-08-21'
WHERE NOT EXISTS (SELECT 1 FROM scoring_configs WHERE config_key = 'tdth_he_so');
INSERT INTO scoring_configs (config_key, config_value, effective_from)
SELECT 'tdth_buoc_diem', '{"value":1,"note":"Bước điểm khi chấm nhanh"}', DATE '2000-01-01'
WHERE NOT EXISTS (SELECT 1 FROM scoring_configs WHERE config_key = 'tdth_buoc_diem');
-- 4) Nhật ký cho nhóm tiêu chí và môn học
DROP TRIGGER IF EXISTS trg_audit ON criteria_groups;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON criteria_groups FOR EACH ROW EXECUTE FUNCTION write_audit();
DROP TRIGGER IF EXISTS trg_audit ON subjects;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON subjects FOR EACH ROW EXECUTE FUNCTION write_audit();
-- 5) Lớp 2026–2027 (nếu lần trước chưa có)
INSERT INTO classes (school_year_id, class_name, grade)
SELECT y.id, v.n, substr(v.n,1,1)::smallint
FROM school_years y, (VALUES ('6A'),('6B'),('6C'),('6D'),('6E'),('7A'),('7B'),('7C'),('7D'),('7E'),
  ('8A'),('8B'),('8C'),('8D'),('9A'),('9B'),('9C'),('9D'),('9E')) AS v(n)
WHERE y.name = '2026-2027'
ON CONFLICT (school_year_id, class_name) DO NOTHING;
SELECT 'Cập nhật 1.2 xong' AS ket_qua, (SELECT count(*) FROM criteria WHERE gvbm_can_record) AS tieu_chi_gvbm_ghi, (SELECT count(*) FROM classes) AS so_lop;
