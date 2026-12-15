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
