-- =====================================================================
--  CẬP NHẬT 1.3 – ĐỘI VIÊN SỐ (Supabase › SQL Editor › dán toàn bộ › Run)
--  Cần chạy SAU supabase_update_1_2.sql. Chạy lại nhiều lần không sao.
--  Nội dung: điểm đặc thù/điểm cộng, thông tin cá nhân học sinh, cột mẫu
--  tổng hợp tuần, tạo tài khoản & đặt lại mật khẩu do Admin thực hiện.
-- =====================================================================

-- 1) Cột trong mẫu "Tổng hợp thi đua tuần" cho từng tiêu chí
ALTER TABLE criteria ADD COLUMN IF NOT EXISTS report_col VARCHAR(20);
UPDATE criteria c SET report_col = v.col FROM (VALUES
 ('CC-01','CC_P'),('CC-02','CC_K'),('VS-01','KIENG'),('VS-02','TRUC'),('VS-03','TRUC'),('VS-04','TRUC'),('VS-05','TRUC'),('VS-06','TRUC'),
 ('KH-22','TRUC'),('KH-23','TRUC'),('YT-01','YTHUC'),('YT-15','YTHUC'),('YT-03','QUANAO'),('YT-04','QUANAO'),('YT-06','QUANAO'),
 ('YT-02A','DAUTOC'),('YT-02B','DAUTOC'),('YT-05','DIMUON'),('CC-03','BOGIO_P'),('CC-04','BOGIO_K'),('SH-01','DAUGIO'),('SH-02','DAUGIO'),
 ('YT-13','DAODUC'),('YT-12A','DANHNHAU'),('YT-12B','DANHNHAU'),('YT-11','DANHBAI'),('YT-14','GLTHI'),('YT-07','DORAC'),('YT-08','XARAC'),
 ('YT-09','ANQUA'),('YT-10','DIENTHOAI'),('KH-21','GLTD')) AS v(code, col)
WHERE c.code = v.code AND c.report_col IS NULL;

-- 2) Điểm đặc thù / điểm cộng theo tuần
CREATE TABLE IF NOT EXISTS bonus_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  week_start DATE NOT NULL,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('dac_thu','cong')),
  points NUMERIC(8,2) NOT NULL,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (class_id, week_start, kind)
);
ALTER TABLE bonus_points ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_bp_read ON bonus_points;  CREATE POLICY p_bp_read ON bonus_points FOR SELECT TO authenticated USING (is_active_user());
DROP POLICY IF EXISTS p_bp_admin ON bonus_points; CREATE POLICY p_bp_admin ON bonus_points FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE OR REPLACE FUNCTION guard_bonus_locked() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF week_locked(COALESCE(NEW.week_start, OLD.week_start)) OR (TG_OP = 'UPDATE' AND week_locked(OLD.week_start)) THEN
    RAISE EXCEPTION 'Dữ liệu tuần này đã khóa (locked), không thể thay đổi'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS trg_lock_bonus ON bonus_points;
CREATE TRIGGER trg_lock_bonus BEFORE INSERT OR UPDATE OR DELETE ON bonus_points FOR EACH ROW EXECUTE FUNCTION guard_bonus_locked();
DROP TRIGGER IF EXISTS trg_audit ON bonus_points;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON bonus_points FOR EACH ROW EXECUTE FUNCTION write_audit();

-- 3) Thông tin cá nhân học sinh (tách bảng: học sinh cờ đỏ/ban cán sự KHÔNG xem được)
CREATE TABLE IF NOT EXISTS student_private (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
  dob DATE,
  address TEXT,
  phone VARCHAR(20),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE student_private ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_sp_read ON student_private;
CREATE POLICY p_sp_read ON student_private FOR SELECT TO authenticated USING (
  is_staff() OR EXISTS (SELECT 1 FROM students s WHERE s.id = student_private.student_id AND s.class_id IN (SELECT my_class_ids(ARRAY['gvcn']))));
DROP POLICY IF EXISTS p_sp_write ON student_private;
CREATE POLICY p_sp_write ON student_private FOR ALL TO authenticated USING (
  is_admin() OR EXISTS (SELECT 1 FROM students s WHERE s.id = student_private.student_id AND s.class_id IN (SELECT my_class_ids(ARRAY['gvcn']))))
  WITH CHECK (is_admin() OR EXISTS (SELECT 1 FROM students s WHERE s.id = student_private.student_id AND s.class_id IN (SELECT my_class_ids(ARRAY['gvcn']))));
DROP TRIGGER IF EXISTS trg_audit ON student_private;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON student_private FOR EACH ROW EXECUTE FUNCTION write_audit();

-- 4) Admin tạo tài khoản (dùng cho "Tạo tài khoản" và nhập Excel tài khoản)
CREATE OR REPLACE FUNCTION admin_create_user(p_username TEXT, p_password TEXT, p_full_name TEXT, p_roles TEXT[] DEFAULT '{}', p_phone TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, auth AS $$
DECLARE v_id UUID := gen_random_uuid(); v_user TEXT := lower(trim(p_username)); v_email TEXT; r TEXT;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Chỉ Tổng phụ trách (Admin) được tạo tài khoản'; END IF;
  IF v_user !~ '^[a-z0-9._]{3,30}$' THEN RAISE EXCEPTION 'Tên đăng nhập "%" không hợp lệ', p_username; END IF;
  IF length(coalesce(p_password,'')) < 6 THEN RAISE EXCEPTION 'Mật khẩu tối thiểu 6 ký tự'; END IF;
  v_email := v_user || '@doivienso.thcs1dabac.edu.vn';
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) OR EXISTS (SELECT 1 FROM profiles WHERE username = v_user) THEN
    RAISE EXCEPTION 'Tên đăng nhập "%" đã tồn tại', v_user; END IF;
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          crypt(p_password, gen_salt('bf')), NOW(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('username', v_user, 'full_name', p_full_name), NOW(), NOW(), '', '', '', '');
  INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', NOW(), NOW(), NOW());
  -- hồ sơ do trigger handle_new_user tạo; kích hoạt ngay và gán vai trò
  UPDATE profiles SET status = 'active', full_name = p_full_name, phone = p_phone WHERE id = v_id;
  FOREACH r IN ARRAY coalesce(p_roles, '{}') LOOP
    IF r IN ('admin','ldt','gvcn','gvbm','codo','bcs') THEN
      INSERT INTO user_roles (user_id, role) VALUES (v_id, r) ON CONFLICT DO NOTHING; END IF;
  END LOOP;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION admin_create_user(TEXT, TEXT, TEXT, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_create_user(TEXT, TEXT, TEXT, TEXT[], TEXT) TO authenticated;

-- 5) Admin đặt lại mật khẩu (người dùng quên mật khẩu)
CREATE OR REPLACE FUNCTION admin_set_password(p_username TEXT, p_password TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, auth AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Chỉ Tổng phụ trách (Admin) được đặt lại mật khẩu'; END IF;
  IF length(coalesce(p_password,'')) < 6 THEN RAISE EXCEPTION 'Mật khẩu tối thiểu 6 ký tự'; END IF;
  UPDATE auth.users SET encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = NOW()
   WHERE email = lower(trim(p_username)) || '@doivienso.thcs1dabac.edu.vn';
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tài khoản "%"', p_username; END IF;
  RETURN TRUE;
END $$;
REVOKE ALL ON FUNCTION admin_set_password(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_set_password(TEXT, TEXT) TO authenticated;

SELECT 'Cập nhật 1.3 xong' AS ket_qua,
       (SELECT count(*) FROM criteria WHERE report_col IS NOT NULL) AS tieu_chi_co_cot_mau;
