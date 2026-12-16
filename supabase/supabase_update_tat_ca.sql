-- ĐỘI VIÊN SỐ – GỘP TẤT CẢ CẬP NHẬT 1.2 → 1.8. Dán toàn bộ vào Supabase › SQL Editor › Run. Chạy lại nhiều lần không sao.

-- ################ supabase_update_1_2.sql ################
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

-- ################ supabase_update_1_3.sql ################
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

-- ################ supabase_update_1_4.sql ################
-- =====================================================================
--  CẬP NHẬT 1.4 – ĐỘI VIÊN SỐ (Supabase › SQL Editor › dán › Run)
--  Cần chạy sau 1.3. Chạy lại nhiều lần không sao.
--  Nhập TKB theo mẫu trường: tên giáo viên trên TKB, môn không chấm sổ TDTH.
-- =====================================================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS short_name VARCHAR(150);
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS graded BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE subjects SET graded = FALSE WHERE subject_name IN ('Sinh hoạt dưới cờ', 'Sinh hoạt lớp');
SELECT 'Cập nhật 1.4 xong' AS ket_qua;

-- ################ supabase_update_1_5.sql ################
-- =====================================================================
--  CẬP NHẬT 1.5 – NHẮC LỊCH DẠY (Supabase › SQL Editor › dán › Run)
--  Máy chủ tự ghi vào mục "Thông báo" của từng giáo viên các tiết dạy trong ngày:
--  06:45 (buổi sáng) và 12:45 (buổi chiều), Thứ Hai → Thứ Bảy, giờ Việt Nam.
--  Dùng pg_cron có sẵn trên Supabase. Chạy lại nhiều lần không sao.
-- =====================================================================
CREATE OR REPLACE FUNCTION notify_today_lessons(p_session TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d DATE := (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  wd INT := EXTRACT(ISODOW FROM (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int;   -- 1 = Thứ Hai
  labels TEXT[] := ARRAY['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
  v_title TEXT; r RECORD; n INT := 0;
BEGIN
  v_title := 'Lịch dạy ' || CASE WHEN p_session = 'sang' THEN 'buổi sáng' ELSE 'buổi chiều' END
             || ' – ' || labels[wd] || ' ' || to_char(d, 'DD/MM');
  FOR r IN
    SELECT t.teacher_id,
           string_agg('Tiết ' || t.period_number || ': lớp ' || c.class_name || ' – ' || s.subject_name, E'\n' ORDER BY t.period_number) AS body
      FROM timetables t
      JOIN classes c  ON c.id = t.class_id AND c.active
      JOIN subjects s ON s.id = t.subject_id
      JOIN profiles p ON p.id = t.teacher_id AND p.status = 'active'
     WHERE t.weekday = wd AND t.session = p_session
       AND t.effective_from <= d AND (t.effective_to IS NULL OR t.effective_to >= d)
     GROUP BY t.teacher_id
  LOOP
    IF NOT EXISTS (SELECT 1 FROM notifications x WHERE x.user_id = r.teacher_id AND x.title = v_title
                   AND (x.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = d) THEN
      INSERT INTO notifications (user_id, title, body) VALUES (r.teacher_id, v_title, r.body);
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION notify_today_lessons(TEXT) FROM PUBLIC, anon, authenticated;

-- Hẹn giờ (pg_cron chạy theo giờ UTC): 06:45 VN = 23:45 UTC hôm trước; 12:45 VN = 05:45 UTC
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname IN ('nhac_lich_day_sang', 'nhac_lich_day_chieu');
  PERFORM cron.schedule('nhac_lich_day_sang',  '45 23 * * 0-5', $c$SELECT public.notify_today_lessons('sang')$c$);
  PERFORM cron.schedule('nhac_lich_day_chieu', '45 5 * * 1-6',  $c$SELECT public.notify_today_lessons('chieu')$c$);
  RAISE NOTICE 'Đã hẹn nhắc lịch dạy 06:45 và 12:45 (Thứ Hai – Thứ Bảy)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Chưa bật được pg_cron (%). Vào Database › Extensions, bật "pg_cron" rồi chạy lại file này.', SQLERRM;
END $$;


-- Sửa tài khoản "mồ côi": đã có trong Authentication nhưng chưa có hồ sơ (đăng ký lúc máy chủ chưa đủ bảng)
INSERT INTO profiles (id, full_name, username, status)
SELECT u.id, COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
       COALESCE(u.raw_user_meta_data->>'username', split_part(u.email, '@', 1)), 'pending'
  FROM auth.users u LEFT JOIN profiles p ON p.id = u.id
 WHERE p.id IS NULL
ON CONFLICT DO NOTHING;

SELECT 'Cập nhật 1.5 xong' AS ket_qua,
       (SELECT count(*) FROM pg_extension WHERE extname = 'pg_cron') AS da_bat_pg_cron;

-- ################ supabase_update_1_6.sql ################
-- =====================================================================
--  CẬP NHẬT 1.6 – QUÊN MẬT KHẨU (Supabase › SQL Editor › dán › Run)
--  1) Mã khôi phục: người dùng tự tạo khi đã đăng nhập, dùng để tự đặt lại mật khẩu.
--  2) Yêu cầu hỗ trợ: gửi Tổng phụ trách (thông báo trong app) để được đặt lại.
--  Chạy lại nhiều lần không sao.
-- =====================================================================
CREATE TABLE IF NOT EXISTS account_recovery (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE account_recovery ENABLE ROW LEVEL SECURITY;   -- không ai đọc trực tiếp; chỉ qua hàm bên dưới

CREATE TABLE IF NOT EXISTS password_reset_attempts (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  kind TEXT NOT NULL,               -- 'code' | 'help'
  ok BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE password_reset_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS ix_pra_user ON password_reset_attempts (username, created_at DESC);

-- Tạo (hoặc tạo lại) mã khôi phục cho chính mình. Trả mã MỘT LẦN, chỉ lưu bản băm.
CREATE OR REPLACE FUNCTION create_recovery_code()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE alphabet TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v TEXT := ''; b BYTEA := gen_random_bytes(10); i INT;
BEGIN
  IF auth.uid() IS NULL OR NOT is_active_user() THEN RAISE EXCEPTION 'Cần đăng nhập'; END IF;
  FOR i IN 0..9 LOOP v := v || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); END LOOP;
  INSERT INTO account_recovery (user_id, code_hash, created_at) VALUES (auth.uid(), crypt(v, gen_salt('bf')), NOW())
  ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, created_at = NOW();
  RETURN substr(v, 1, 5) || '-' || substr(v, 6, 5);
END $$;

CREATE OR REPLACE FUNCTION my_recovery_status()
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT created_at FROM account_recovery WHERE user_id = auth.uid();
$$;

-- Tự đặt lại mật khẩu bằng mã khôi phục (không cần đăng nhập). Giới hạn 5 lần sai / 15 phút.
CREATE OR REPLACE FUNCTION reset_password_with_code(p_username TEXT, p_code TEXT, p_new_password TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, auth AS $$
DECLARE v_user TEXT := lower(trim(p_username)); v_code TEXT := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
        v_id UUID; v_hash TEXT;
BEGIN
  IF (SELECT count(*) FROM password_reset_attempts WHERE username = v_user AND kind = 'code' AND NOT ok AND created_at > NOW() - INTERVAL '15 minutes') >= 5 THEN
    RAISE EXCEPTION 'Nhập sai quá nhiều lần. Thử lại sau 15 phút hoặc nhờ Tổng phụ trách đặt lại.'; END IF;
  IF length(coalesce(p_new_password, '')) < 6 THEN RAISE EXCEPTION 'Mật khẩu mới tối thiểu 6 ký tự'; END IF;
  SELECT p.id, r.code_hash INTO v_id, v_hash FROM profiles p JOIN account_recovery r ON r.user_id = p.id WHERE p.username = v_user AND p.status = 'active';
  IF v_id IS NULL OR v_hash IS NULL OR crypt(v_code, v_hash) <> v_hash THEN
    INSERT INTO password_reset_attempts (username, kind, ok) VALUES (v_user, 'code', FALSE);
    RAISE EXCEPTION 'Tên đăng nhập hoặc mã khôi phục không đúng'; END IF;
  UPDATE auth.users SET encrypted_password = crypt(p_new_password, gen_salt('bf')), updated_at = NOW() WHERE id = v_id;
  DELETE FROM account_recovery WHERE user_id = v_id;               -- mã chỉ dùng một lần
  INSERT INTO password_reset_attempts (username, kind, ok) VALUES (v_user, 'code', TRUE);
  INSERT INTO audit_logs (user_id, action, table_name, record_id, new_data) VALUES (v_id, 'RESET_PASSWORD', 'profiles', v_id, '{"via":"recovery_code"}');
  RETURN TRUE;
END $$;

-- Gửi yêu cầu hỗ trợ tới Tổng phụ trách (không tiết lộ tên đăng nhập có tồn tại hay không). Tối đa 3 lần / giờ.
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
      FROM user_roles ur WHERE ur.role = 'admin';
  END IF;
  RETURN TRUE;
END $$;

REVOKE ALL ON FUNCTION create_recovery_code(), my_recovery_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_recovery_code(), my_recovery_status() TO authenticated;
GRANT EXECUTE ON FUNCTION reset_password_with_code(TEXT, TEXT, TEXT), request_password_help(TEXT, TEXT, TEXT) TO anon, authenticated;

SELECT 'Cập nhật 1.6 xong' AS ket_qua;

-- ################ supabase_update_1_7.sql ################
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

-- ################ supabase_update_1_8.sql ################
-- =====================================================================
--  CẬP NHẬT 1.8 – THÔNG BÁO KẾ HOẠCH CÔNG TÁC ĐỘI VÀ GÓP Ý
--  (Supabase › SQL Editor › dán › Run). Chạy lại nhiều lần không sao.
--  • Thêm kế hoạch mới / sửa thời gian, nội dung kế hoạch → báo cho mọi tài khoản đang hoạt động.
--  • Có góp ý mới → báo cho Tổng phụ trách (Admin) và Liên đội trưởng.
--  • Góp ý được trả lời → báo cho người gửi góp ý.
--  Máy chủ tự tạo thông báo (người gửi không cần quyền xem danh sách Admin).
-- =====================================================================

CREATE OR REPLACE FUNCTION notify_plan_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title TEXT; v_body TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.title IS NOT DISTINCT FROM OLD.title AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
     AND NEW.end_date IS NOT DISTINCT FROM OLD.end_date AND NEW.content IS NOT DISTINCT FROM OLD.content
     AND NEW.owner_name IS NOT DISTINCT FROM OLD.owner_name THEN
    RETURN NEW;                                   -- chỉ đổi tiến độ: không báo
  END IF;
  v_title := CASE WHEN TG_OP = 'INSERT' THEN 'Kế hoạch mới: ' ELSE 'Kế hoạch cập nhật: ' END || left(NEW.title, 200);
  v_body := 'Thời gian: ' || to_char(NEW.start_date, 'DD/MM/YYYY')
            || CASE WHEN NEW.end_date IS NOT NULL THEN ' – ' || to_char(NEW.end_date, 'DD/MM/YYYY') ELSE '' END
            || CASE WHEN coalesce(NEW.owner_name, '') <> '' THEN E'\nPhụ trách: ' || NEW.owner_name ELSE '' END
            || CASE WHEN coalesce(NEW.content, '') <> '' THEN E'\n' || left(NEW.content, 300) ELSE '' END;
  INSERT INTO notifications (user_id, title, body)
  SELECT p.id, v_title, v_body FROM profiles p
   WHERE p.status = 'active' AND p.id IS DISTINCT FROM auth.uid();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_plan ON plans;
CREATE TRIGGER trg_notify_plan AFTER INSERT OR UPDATE ON plans FOR EACH ROW EXECUTE FUNCTION notify_plan_change();

CREATE OR REPLACE FUNCTION notify_contribution()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT full_name INTO v_name FROM profiles WHERE id = NEW.created_by;
    INSERT INTO notifications (user_id, title, body)
    SELECT DISTINCT ur.user_id, 'Góp ý mới: ' || NEW.category,
           coalesce(v_name, '') || E':\n' || left(NEW.content, 400)
      FROM user_roles ur JOIN profiles a ON a.id = ur.user_id AND a.status = 'active'
     WHERE ur.role IN ('admin', 'ldt') AND ur.user_id <> NEW.created_by;
  ELSIF NEW.response IS DISTINCT FROM OLD.response AND coalesce(NEW.response, '') <> '' THEN
    INSERT INTO notifications (user_id, title, body)
    SELECT NEW.created_by, 'Góp ý của bạn đã được phản hồi',
           'Góp ý: ' || left(NEW.content, 150) || E'\nPhản hồi: ' || left(NEW.response, 400)
     WHERE EXISTS (SELECT 1 FROM profiles WHERE id = NEW.created_by AND status = 'active');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_contribution ON contributions;
CREATE TRIGGER trg_notify_contribution AFTER INSERT OR UPDATE ON contributions FOR EACH ROW EXECUTE FUNCTION notify_contribution();

CREATE INDEX IF NOT EXISTS ix_nt_user_unread ON notifications (user_id, is_read, created_at DESC);

NOTIFY pgrst, 'reload schema';
SELECT 'Cập nhật 1.8 xong' AS ket_qua;
NOTIFY pgrst, 'reload schema';
SELECT 'Đã cập nhật đủ 1.2 → 1.8' AS ket_qua;
