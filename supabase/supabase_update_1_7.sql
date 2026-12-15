-- =====================================================================
--  CẬP NHẬT 1.7 (Supabase › SQL Editor › dán › Run). Chạy lại nhiều lần không sao.
--  1) GVCN nhập danh sách lớp: thêm "Mã số định danh" (lưu ở bảng thông tin riêng, bảo mật)
--  2) GVCN nhập thời khóa biểu cho LỚP MÌNH chủ nhiệm
--  3) Tài khoản "Đã khóa" không nhận thông báo yêu cầu cấp lại mật khẩu
-- =====================================================================
ALTER TABLE student_private ADD COLUMN IF NOT EXISTS ma_dinh_danh VARCHAR(20);
CREATE INDEX IF NOT EXISTS ix_sp_mdd ON student_private (ma_dinh_danh);

-- GVCN được thêm/sửa/xóa TKB của lớp mình chủ nhiệm (Admin vẫn sửa được toàn trường)
DROP POLICY IF EXISTS p_gvcn_tt ON timetables;
CREATE POLICY p_gvcn_tt ON timetables FOR ALL TO authenticated
  USING (is_active_user() AND class_id IN (SELECT my_class_ids(ARRAY['gvcn'])))
  WITH CHECK (is_active_user() AND class_id IN (SELECT my_class_ids(ARRAY['gvcn'])));

-- Yêu cầu cấp lại mật khẩu chỉ gửi tới Admin đang hoạt động
CREATE OR REPLACE FUNCTION request_password_help(p_username TEXT, p_phone TEXT, p_note TEXT DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user TEXT := lower(trim(p_username)); p RECORD;
BEGIN
  IF length(v_user) < 3 THEN RAISE EXCEPTION 'Nhập tên đăng nhập'; END IF;
  IF (SELECT count(*) FROM password_reset_attempts WHERE username = v_user AND kind = 'help' AND created_at > NOW() - INTERVAL '1 hour') >= 3 THEN
    RAISE EXCEPTION 'Đã gửi yêu cầu. Vui lòng chờ Tổng phụ trách liên hệ.'; END IF;
  INSERT INTO password_reset_attempts (username, kind, ok) VALUES (v_user, 'help', TRUE);
  SELECT id, full_name, phone INTO p FROM profiles WHERE username = v_user;
  IF p.id IS NOT NULL THEN
    INSERT INTO notifications (user_id, title, body)
    SELECT ur.user_id, 'Yêu cầu cấp lại mật khẩu: ' || v_user,
           p.full_name || ' (' || v_user || ') – SĐT nhập: ' || left(coalesce(p_phone, ''), 20)
           || CASE WHEN p.phone IS NOT NULL THEN ' (SĐT trong hồ sơ: ' || p.phone || ')' ELSE '' END
           || CASE WHEN coalesce(p_note, '') <> '' THEN E'\nGhi chú: ' || left(p_note, 300) ELSE '' END
           || E'\nĐặt lại tại Quản trị › Tài khoản › Phân quyền › Đặt lại mật khẩu.'
      FROM user_roles ur JOIN profiles a ON a.id = ur.user_id AND a.status = 'active'
     WHERE ur.role = 'admin';
  END IF;
  RETURN TRUE;
END $$;
GRANT EXECUTE ON FUNCTION request_password_help(TEXT, TEXT, TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
SELECT 'Cập nhật 1.7 xong' AS ket_qua;
