-- =====================================================================
--  ĐỘI VIÊN SỐ – LIÊN ĐỘI TRƯỜNG THCS 1 ĐÁ BẠC
--  Cơ sở dữ liệu Supabase/PostgreSQL: bảng, ràng buộc, phân quyền (RLS),
--  trigger tính điểm phía máy chủ, khóa tuần, nhật ký.
--  Cách dùng: Supabase › SQL Editor › dán toàn bộ file › Run (chạy 1 lần).
-- =====================================================================
SET TIME ZONE 'Asia/Ho_Chi_Minh';
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- BẢNG
CREATE TABLE IF NOT EXISTS school_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(20) NOT NULL UNIQUE,
  start_date DATE NOT NULL, end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (start_date < end_date)
);

CREATE TABLE IF NOT EXISTS weeks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id UUID NOT NULL REFERENCES school_years(id),
  week_number SMALLINT NOT NULL,
  start_date DATE NOT NULL, end_date DATE NOT NULL,
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (school_year_id, week_number), CHECK (start_date <= end_date)
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name VARCHAR(150) NOT NULL,
  username VARCHAR(100) UNIQUE NOT NULL,
  phone VARCHAR(20),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','disabled')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin','ldt','gvcn','gvbm','codo','bcs')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id UUID NOT NULL REFERENCES school_years(id),
  class_name VARCHAR(20) NOT NULL,
  grade SMALLINT NOT NULL CHECK (grade BETWEEN 6 AND 9),
  homeroom_teacher_id UUID REFERENCES profiles(id),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (school_year_id, class_name)
);

CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  full_name VARCHAR(150) NOT NULL,
  code VARCHAR(30), gender VARCHAR(10),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_name VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id),
  assignment_type VARCHAR(20) NOT NULL CHECK (assignment_type IN ('gvcn','gvbm','codo','bcs')),
  weekday SMALLINT CHECK (weekday BETWEEN 1 AND 7),
  session VARCHAR(10) CHECK (session IN ('sang','chieu')),
  valid_from DATE NOT NULL, valid_to DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE TABLE IF NOT EXISTS timetables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  teacher_id UUID NOT NULL REFERENCES profiles(id),
  subject_id UUID NOT NULL REFERENCES subjects(id),
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  session VARCHAR(10) NOT NULL DEFAULT 'sang' CHECK (session IN ('sang','chieu')),
  period_number SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 10),
  effective_from DATE NOT NULL, effective_to DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS criteria_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS criteria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES criteria_groups(id),
  code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(250) NOT NULL,
  calculation_type VARCHAR(30) NOT NULL CHECK (calculation_type IN ('per_student','per_occurrence','per_session','per_item','fixed','range','stepped','multiplier','manual')),
  deduction_rate NUMERIC(8,2) NOT NULL DEFAULT 0,
  min_deduction NUMERIC(8,2), max_deduction NUMERIC(8,2),
  unit VARCHAR(40),
  max_per_session NUMERIC(8,2),
  requires_evidence BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL, effective_to DATE,
  note TEXT,
  source VARCHAR(20) NOT NULL DEFAULT 'QC_NENEP' CHECK (source IN ('QC_NENEP','TDTH_GHI','TDTH_TRU_TIET','TDTH_PHOI_HOP')),
  gvbm_can_record BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lesson_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  teacher_id UUID NOT NULL REFERENCES profiles(id),
  subject_id UUID NOT NULL REFERENCES subjects(id),
  timetable_id UUID REFERENCES timetables(id),
  lesson_date DATE NOT NULL,
  session VARCHAR(10) NOT NULL DEFAULT 'sang' CHECK (session IN ('sang','chieu')),
  period_number SMALLINT NOT NULL,
  score NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 10),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','graded','cancelled','not_held')),
  is_counted BOOLEAN NOT NULL DEFAULT FALSE,
  strengths TEXT, weaknesses TEXT, recommendation TEXT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  -- Tiết chưa chấm: lưu 0, KHÔNG tính mẫu số; chấm 0 điểm: tính mẫu số
  CHECK ((status = 'pending' AND score = 0 AND is_counted = FALSE)
      OR (status = 'graded' AND is_counted = TRUE)
      OR (status IN ('cancelled','not_held') AND is_counted = FALSE AND score = 0)),
  UNIQUE (class_id, lesson_date, session, period_number)
);

CREATE TABLE IF NOT EXISTS discipline_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  student_id UUID REFERENCES students(id),
  criterion_id UUID NOT NULL REFERENCES criteria(id),
  recorded_by UUID NOT NULL REFERENCES profiles(id),
  occurrence_date DATE NOT NULL,
  session VARCHAR(10) NOT NULL CHECK (session IN ('sang','chieu')),
  quantity NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  chosen_value NUMERIC(8,2),
  base_record_id UUID REFERENCES discipline_records(id),
  unit_deduction NUMERIC(8,2) NOT NULL DEFAULT 0,       -- mức trừ áp dụng tại thời điểm ghi
  total_deduction NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (total_deduction >= 0),
  description TEXT,
  source VARCHAR(10) NOT NULL DEFAULT 'codo' CHECK (source IN ('codo','gvbm','admin')),
  lesson_record_id UUID REFERENCES lesson_records(id),
  status VARCHAR(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft','submitted','under_review','disputed','approved','rejected','locked')),
  reviewed_by UUID REFERENCES profiles(id), reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  inspect_date DATE NOT NULL,
  session VARCHAR(10) NOT NULL CHECK (session IN ('sang','chieu')),
  inspector_id UUID NOT NULL REFERENCES profiles(id),
  violation_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type VARCHAR(20) NOT NULL CHECK (record_type IN ('discipline','lesson')),
  record_id UUID NOT NULL,
  class_id UUID NOT NULL REFERENCES classes(id),
  submitted_by UUID NOT NULL REFERENCES profiles(id),
  reason TEXT NOT NULL CHECK (length(reason) >= 10),
  proposed_score NUMERIC(4,2) CHECK (proposed_score IS NULL OR proposed_score BETWEEN 0 AND 10),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  resolution TEXT,
  resolved_by UUID REFERENCES profiles(id), resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type VARCHAR(30) NOT NULL,
  record_id UUID NOT NULL,
  file_path TEXT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS self_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  report_date DATE NOT NULL,
  report_type VARCHAR(20) NOT NULL CHECK (report_type IN ('nenep','vesinh','trucnhat','hoatdong','dexuat')),
  content TEXT NOT NULL,
  self_score NUMERIC(8,2),
  created_by UUID NOT NULL REFERENCES profiles(id),
  status VARCHAR(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','seen')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS weekly_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_id UUID NOT NULL UNIQUE REFERENCES weeks(id),
  draft JSONB, content JSONB,
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','edited','approved')),
  created_by UUID REFERENCES profiles(id),
  approved_by UUID REFERENCES profiles(id), approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(250) NOT NULL,
  start_date DATE NOT NULL, end_date DATE,
  content TEXT, owner_name VARCHAR(150),
  progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content TEXT NOT NULL, category VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new','processing','done')),
  response TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title VARCHAR(250) NOT NULL, body TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scoring_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_key VARCHAR(80) NOT NULL,
  config_value JSONB NOT NULL,
  effective_from DATE NOT NULL, effective_to DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS score_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id),
  period_type VARCHAR(10) NOT NULL CHECK (period_type IN ('day','week','month')),
  period_start DATE NOT NULL, period_end DATE NOT NULL,
  discipline_total NUMERIC(12,4) DEFAULT 0,
  nenep_score NUMERIC(12,4),
  lesson_score_sum NUMERIC(12,4) DEFAULT 0,
  lesson_count INTEGER DEFAULT 0,
  lesson_average NUMERIC(8,4), tdth_score NUMERIC(8,4), total_score NUMERIC(12,4),
  missing_lesson_count INTEGER DEFAULT 0,
  ranking INTEGER,
  status VARCHAR(20) DEFAULT 'draft',
  calculated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (class_id, period_type, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  action VARCHAR(20) NOT NULL,
  table_name VARCHAR(100) NOT NULL,
  record_id UUID,
  old_data JSONB, new_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_disc_class_date ON discipline_records (class_id, occurrence_date);
CREATE INDEX IF NOT EXISTS ix_disc_date_status ON discipline_records (occurrence_date, status);
CREATE INDEX IF NOT EXISTS ix_lesson_class_date ON lesson_records (class_id, lesson_date);
CREATE INDEX IF NOT EXISTS ix_lesson_teacher_date ON lesson_records (teacher_id, lesson_date);
CREATE INDEX IF NOT EXISTS ix_assign_user ON class_assignments (user_id);
CREATE INDEX IF NOT EXISTS ix_notif_user ON notifications (user_id, is_read);
CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS ix_appeal_record ON appeals (record_id);
CREATE INDEX IF NOT EXISTS ix_evidence_record ON evidence (record_id);

-- ---------------------------------------------------------------- HÀM PHÂN QUYỀN
CREATE OR REPLACE FUNCTION is_active_user() RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND status = 'active');
$$;
CREATE OR REPLACE FUNCTION has_role(r TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT is_active_user() AND EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = r);
$$;
CREATE OR REPLACE FUNCTION is_admin() RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT has_role('admin'); $$;
CREATE OR REPLACE FUNCTION is_staff() RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT has_role('admin') OR has_role('ldt'); $$;

-- Các lớp người dùng được phân công (theo loại), còn hiệu lực hôm nay
CREATE OR REPLACE FUNCTION my_class_ids(types TEXT[]) RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT class_id FROM class_assignments
   WHERE user_id = auth.uid() AND assignment_type = ANY(types)
     AND valid_from <= CURRENT_DATE AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)
     AND is_active_user()
  UNION
  SELECT id FROM classes WHERE 'gvcn' = ANY(types) AND homeroom_teacher_id = auth.uid() AND is_active_user();
$$;
CREATE OR REPLACE FUNCTION teaches_class(cid UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT is_active_user() AND (
    EXISTS (SELECT 1 FROM timetables WHERE teacher_id = auth.uid() AND class_id = cid AND (effective_to IS NULL OR effective_to >= CURRENT_DATE - 60))
    OR cid IN (SELECT my_class_ids(ARRAY['gvbm'])));
$$;
CREATE OR REPLACE FUNCTION can_see_class(cid UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT is_staff() OR cid IN (SELECT my_class_ids(ARRAY['gvcn','bcs','codo'])) OR teaches_class(cid);
$$;
CREATE OR REPLACE FUNCTION week_locked(d DATE) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM weeks WHERE locked AND d BETWEEN start_date AND end_date);
$$;

-- ---------------------------------------------------------------- TRIGGER NGHIỆP VỤ
-- 1) Tự tạo hồ sơ khi đăng ký. Người đầu tiên → Admin (Tổng phụ trách), đã kích hoạt.
CREATE OR REPLACE FUNCTION handle_new_user() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE first_user BOOLEAN;
BEGIN
  SELECT NOT EXISTS (SELECT 1 FROM user_roles WHERE role = 'admin') INTO first_user;
  INSERT INTO profiles (id, full_name, username, status)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)),
          COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email,'@',1)),
          CASE WHEN first_user THEN 'active' ELSE 'pending' END);
  IF first_user THEN INSERT INTO user_roles (user_id, role) VALUES (NEW.id, 'admin'); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- 2) Máy chủ tự tính điểm trừ (không tin số liệu gửi từ ứng dụng)
CREATE OR REPLACE FUNCTION calc_discipline() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c criteria%ROWTYPE; base NUMERIC; t NUMERIC; u NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.quantity = OLD.quantity AND NEW.chosen_value IS NOT DISTINCT FROM OLD.chosen_value
     AND NEW.criterion_id = OLD.criterion_id AND NEW.base_record_id IS NOT DISTINCT FROM OLD.base_record_id THEN
    NEW.unit_deduction := OLD.unit_deduction; NEW.total_deduction := OLD.total_deduction; RETURN NEW;  -- giữ mức đã áp dụng
  END IF;
  SELECT * INTO c FROM criteria WHERE id = NEW.criterion_id;
  IF NOT FOUND OR NOT c.active THEN RAISE EXCEPTION 'Tiêu chí không tồn tại hoặc đã ngưng áp dụng'; END IF;
  u := c.deduction_rate;
  CASE c.calculation_type
    WHEN 'range' THEN
      IF NEW.chosen_value IS NULL OR NEW.chosen_value < COALESCE(c.min_deduction,0) OR NEW.chosen_value > COALESCE(c.max_deduction,0) THEN
        RAISE EXCEPTION 'Mức trừ phải từ % đến %', c.min_deduction, c.max_deduction; END IF;
      u := NEW.chosen_value; t := NEW.chosen_value * NEW.quantity;
    WHEN 'multiplier' THEN
      SELECT total_deduction INTO base FROM discipline_records WHERE id = NEW.base_record_id;
      IF base IS NULL THEN RAISE EXCEPTION 'Chưa chọn lỗi gốc bị gian lận'; END IF;
      t := c.deduction_rate * base;
    WHEN 'manual' THEN
      IF NOT is_admin() THEN RAISE EXCEPTION 'Chỉ Admin được nhập điểm trừ thủ công'; END IF;
      u := COALESCE(NEW.chosen_value,0); t := u;
    ELSE t := c.deduction_rate * NEW.quantity;
  END CASE;
  IF c.max_per_session IS NOT NULL AND t > c.max_per_session THEN t := c.max_per_session; END IF;
  NEW.unit_deduction := u; NEW.total_deduction := round(t, 4);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_calc_discipline ON discipline_records;
CREATE TRIGGER trg_calc_discipline BEFORE INSERT OR UPDATE ON discipline_records FOR EACH ROW EXECUTE FUNCTION calc_discipline();

-- 3) Khóa tuần: không thêm/sửa/xóa dữ liệu thuộc tuần đã khóa
CREATE OR REPLACE FUNCTION guard_locked() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE d_old DATE; d_new DATE;
BEGIN
  IF TG_TABLE_NAME = 'discipline_records' THEN
    d_old := CASE WHEN TG_OP <> 'INSERT' THEN OLD.occurrence_date END; d_new := CASE WHEN TG_OP <> 'DELETE' THEN NEW.occurrence_date END;
  ELSE
    d_old := CASE WHEN TG_OP <> 'INSERT' THEN OLD.lesson_date END; d_new := CASE WHEN TG_OP <> 'DELETE' THEN NEW.lesson_date END;
  END IF;
  IF (d_old IS NOT NULL AND week_locked(d_old)) OR (d_new IS NOT NULL AND week_locked(d_new)) THEN
    RAISE EXCEPTION 'Dữ liệu tuần này đã khóa (locked), không thể thay đổi';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS trg_lock_disc ON discipline_records;
CREATE TRIGGER trg_lock_disc BEFORE INSERT OR UPDATE OR DELETE ON discipline_records FOR EACH ROW EXECUTE FUNCTION guard_locked();
DROP TRIGGER IF EXISTS trg_lock_lesson ON lesson_records;
CREATE TRIGGER trg_lock_lesson BEFORE INSERT OR UPDATE OR DELETE ON lesson_records FOR EACH ROW EXECUTE FUNCTION guard_locked();

-- 4) Chỉ Admin được xác nhận/bác vi phạm; người khác không đổi trạng thái tùy ý
CREATE OR REPLACE FUNCTION guard_discipline_status() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT is_admin() AND current_setting('app.bypass', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Chỉ Tổng phụ trách được thay đổi trạng thái bản ghi';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_disc_status ON discipline_records;
CREATE TRIGGER trg_disc_status BEFORE UPDATE ON discipline_records FOR EACH ROW EXECUTE FUNCTION guard_discipline_status();

-- 5) Gửi giải trình → bản ghi vi phạm chuyển "Có giải trình" (không tính điểm cho đến khi xử lý)
CREATE OR REPLACE FUNCTION appeal_dispute() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.record_type = 'discipline' THEN
    PERFORM set_config('app.bypass', 'on', true);
    UPDATE discipline_records SET status = 'disputed' WHERE id = NEW.record_id AND status IN ('submitted','approved');
    PERFORM set_config('app.bypass', 'off', true);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_appeal_dispute ON appeals;
CREATE TRIGGER trg_appeal_dispute AFTER INSERT ON appeals FOR EACH ROW EXECUTE FUNCTION appeal_dispute();

-- 6) Nhận xét tuần: chỉ Admin được phê duyệt
CREATE OR REPLACE FUNCTION guard_report_approve() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status <> 'approved') AND NOT is_admin() THEN
    RAISE EXCEPTION 'Chỉ Tổng phụ trách Đội được phê duyệt nhận xét tuần'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_report_approve ON weekly_reports;
CREATE TRIGGER trg_report_approve BEFORE INSERT OR UPDATE ON weekly_reports FOR EACH ROW EXECUTE FUNCTION guard_report_approve();

-- 7) Nhật ký thao tác
CREATE OR REPLACE FUNCTION write_audit() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME,
          COALESCE((CASE WHEN TG_OP <> 'DELETE' THEN NEW.id END), OLD.id),
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN COALESCE(NEW, OLD);
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['discipline_records','lesson_records','appeals','weeks','criteria','profiles','user_roles','class_assignments','weekly_reports','classes','students','timetables','score_summaries','scoring_configs','school_years'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION write_audit()', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- ROW LEVEL SECURITY
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['school_years','weeks','profiles','user_roles','classes','students','subjects','class_assignments','timetables','criteria_groups','criteria','lesson_records','discipline_records','inspections','appeals','evidence','self_reports','weekly_reports','plans','contributions','notifications','scoring_configs','score_summaries','audit_logs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Danh mục dùng chung: mọi tài khoản đang hoạt động được xem; chỉ Admin được sửa
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['school_years','weeks','user_roles','classes','subjects','class_assignments','timetables','criteria_groups','criteria','scoring_configs','score_summaries'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_read ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS p_admin ON %I', t);
    EXECUTE format('CREATE POLICY p_read ON %I FOR SELECT TO authenticated USING (is_active_user())', t);
    EXECUTE format('CREATE POLICY p_admin ON %I FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin())', t);
  END LOOP;
END $$;
-- Đã kích hoạt rồi (dùng khi đăng nhập): mỗi người luôn đọc được vai trò của mình
DROP POLICY IF EXISTS p_own_roles ON user_roles;
CREATE POLICY p_own_roles ON user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Hồ sơ: tự xem hồ sơ mình; tài khoản hoạt động xem được họ tên người khác; Admin quản lý
DROP POLICY IF EXISTS p_profiles_self ON profiles;  CREATE POLICY p_profiles_self ON profiles FOR SELECT TO authenticated USING (id = auth.uid() OR is_active_user());
DROP POLICY IF EXISTS p_profiles_admin ON profiles; CREATE POLICY p_profiles_admin ON profiles FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

-- Học sinh: chỉ người phụ trách lớp xem; Admin, GVCN lớp được sửa
DROP POLICY IF EXISTS p_st_read ON students;  CREATE POLICY p_st_read ON students FOR SELECT TO authenticated USING (can_see_class(class_id));
DROP POLICY IF EXISTS p_st_write ON students; CREATE POLICY p_st_write ON students FOR ALL TO authenticated
  USING (is_admin() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn']))) WITH CHECK (is_admin() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn'])));

-- Sổ TDTH
DROP POLICY IF EXISTS p_ls_read ON lesson_records;
CREATE POLICY p_ls_read ON lesson_records FOR SELECT TO authenticated USING (is_staff() OR teacher_id = auth.uid() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn','bcs'])));
DROP POLICY IF EXISTS p_ls_ins ON lesson_records;
CREATE POLICY p_ls_ins ON lesson_records FOR INSERT TO authenticated WITH CHECK (is_admin() OR (teacher_id = auth.uid() AND has_role('gvbm') AND status = 'pending'));
DROP POLICY IF EXISTS p_ls_upd ON lesson_records;
CREATE POLICY p_ls_upd ON lesson_records FOR UPDATE TO authenticated USING (is_admin() OR (teacher_id = auth.uid() AND has_role('gvbm'))) WITH CHECK (is_admin() OR teacher_id = auth.uid());

-- Vi phạm nề nếp
DROP POLICY IF EXISTS p_dr_read ON discipline_records;
CREATE POLICY p_dr_read ON discipline_records FOR SELECT TO authenticated USING (can_see_class(class_id));
DROP POLICY IF EXISTS p_dr_ins ON discipline_records;
CREATE POLICY p_dr_ins ON discipline_records FOR INSERT TO authenticated WITH CHECK (
  recorded_by = auth.uid() AND status = 'submitted' AND (
    is_admin()
    OR (source = 'codo' AND has_role('codo') AND class_id IN (SELECT my_class_ids(ARRAY['codo'])))
    OR (source = 'gvbm' AND has_role('gvbm') AND teaches_class(class_id))));
DROP POLICY IF EXISTS p_dr_upd ON discipline_records;
CREATE POLICY p_dr_upd ON discipline_records FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS p_dr_del ON discipline_records;
CREATE POLICY p_dr_del ON discipline_records FOR DELETE TO authenticated USING (is_admin() OR (recorded_by = auth.uid() AND status = 'submitted'));

-- Lượt kiểm tra của cờ đỏ
DROP POLICY IF EXISTS p_in_read ON inspections; CREATE POLICY p_in_read ON inspections FOR SELECT TO authenticated USING (can_see_class(class_id));
DROP POLICY IF EXISTS p_in_ins ON inspections;  CREATE POLICY p_in_ins ON inspections FOR INSERT TO authenticated WITH CHECK (inspector_id = auth.uid() AND (is_admin() OR class_id IN (SELECT my_class_ids(ARRAY['codo']))));

-- Giải trình
DROP POLICY IF EXISTS p_ap_read ON appeals; CREATE POLICY p_ap_read ON appeals FOR SELECT TO authenticated USING (is_staff() OR submitted_by = auth.uid() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn','bcs'])));
DROP POLICY IF EXISTS p_ap_ins ON appeals;  CREATE POLICY p_ap_ins ON appeals FOR INSERT TO authenticated WITH CHECK (
  submitted_by = auth.uid() AND status = 'pending' AND (is_admin()
    OR (record_type = 'discipline' AND class_id IN (SELECT my_class_ids(ARRAY['gvcn','bcs'])))
    OR (record_type = 'lesson' AND class_id IN (SELECT my_class_ids(ARRAY['gvcn'])))));
DROP POLICY IF EXISTS p_ap_upd ON appeals;  CREATE POLICY p_ap_upd ON appeals FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

-- Minh chứng: xem được khi xem được bản ghi liên quan
DROP POLICY IF EXISTS p_ev_read ON evidence; CREATE POLICY p_ev_read ON evidence FOR SELECT TO authenticated USING (
  is_staff() OR uploaded_by = auth.uid() OR EXISTS (SELECT 1 FROM discipline_records d WHERE d.id = evidence.record_id));
DROP POLICY IF EXISTS p_ev_ins ON evidence;  CREATE POLICY p_ev_ins ON evidence FOR INSERT TO authenticated WITH CHECK (uploaded_by = auth.uid() AND is_active_user());

-- Tự báo cáo của ban cán sự (tách khỏi dữ liệu chính thức)
DROP POLICY IF EXISTS p_sr_read ON self_reports; CREATE POLICY p_sr_read ON self_reports FOR SELECT TO authenticated USING (is_staff() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn','bcs'])));
DROP POLICY IF EXISTS p_sr_ins ON self_reports;  CREATE POLICY p_sr_ins ON self_reports FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND has_role('bcs') AND class_id IN (SELECT my_class_ids(ARRAY['bcs'])));
DROP POLICY IF EXISTS p_sr_upd ON self_reports;  CREATE POLICY p_sr_upd ON self_reports FOR UPDATE TO authenticated USING (is_staff() OR class_id IN (SELECT my_class_ids(ARRAY['gvcn'])));

-- Nhận xét tuần: Admin + Liên đội trưởng soạn; người khác chỉ xem bản đã duyệt
DROP POLICY IF EXISTS p_wr_read ON weekly_reports;  CREATE POLICY p_wr_read ON weekly_reports FOR SELECT TO authenticated USING (is_staff() OR (status = 'approved' AND is_active_user()));
DROP POLICY IF EXISTS p_wr_write ON weekly_reports; CREATE POLICY p_wr_write ON weekly_reports FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());

-- Kế hoạch
DROP POLICY IF EXISTS p_pl_read ON plans;  CREATE POLICY p_pl_read ON plans FOR SELECT TO authenticated USING (is_active_user());
DROP POLICY IF EXISTS p_pl_write ON plans; CREATE POLICY p_pl_write ON plans FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());

-- Góp ý
DROP POLICY IF EXISTS p_ct_read ON contributions; CREATE POLICY p_ct_read ON contributions FOR SELECT TO authenticated USING (is_admin() OR created_by = auth.uid());
DROP POLICY IF EXISTS p_ct_ins ON contributions;  CREATE POLICY p_ct_ins ON contributions FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND is_active_user());
DROP POLICY IF EXISTS p_ct_upd ON contributions;  CREATE POLICY p_ct_upd ON contributions FOR UPDATE TO authenticated USING (is_admin());

-- Thông báo
DROP POLICY IF EXISTS p_nt_read ON notifications; CREATE POLICY p_nt_read ON notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS p_nt_ins ON notifications;  CREATE POLICY p_nt_ins ON notifications FOR INSERT TO authenticated WITH CHECK (is_active_user());
DROP POLICY IF EXISTS p_nt_upd ON notifications;  CREATE POLICY p_nt_upd ON notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- Nhật ký: chỉ Admin xem; chỉ trigger ghi
DROP POLICY IF EXISTS p_log_read ON audit_logs; CREATE POLICY p_log_read ON audit_logs FOR SELECT TO authenticated USING (is_admin());

-- ---------------------------------------------------------------- KHO ẢNH MINH CHỨNG (riêng tư)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('evidence', 'evidence', false, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS ev_upload ON storage.objects;
CREATE POLICY ev_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'evidence' AND public.is_active_user());
DROP POLICY IF EXISTS ev_read ON storage.objects;
CREATE POLICY ev_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'evidence' AND (public.is_staff() OR owner = auth.uid()
    OR EXISTS (SELECT 1 FROM public.evidence e WHERE e.file_path = storage.objects.name)));

-- ---------------------------------------------------------------- DỮ LIỆU BAN ĐẦU
INSERT INTO subjects (subject_name) VALUES
 ('Toán'),('Ngữ văn'),('Tiếng Anh'),('Khoa học tự nhiên'),('Lịch sử và Địa lí'),('Giáo dục công dân'),
 ('Tin học'),('Công nghệ'),('Giáo dục thể chất'),('Nghệ thuật'),('Hoạt động trải nghiệm'),('Giáo dục địa phương')
ON CONFLICT (subject_name) DO NOTHING;

INSERT INTO scoring_configs (config_key, config_value, effective_from)
SELECT 'diem_nen_tuan', '{"value":100,"note":"Điểm nền nề nếp mỗi tuần"}', DATE '2025-08-21'
WHERE NOT EXISTS (SELECT 1 FROM scoring_configs WHERE config_key = 'diem_nen_tuan');

-- Năm học 2026–2027 (sửa ngày nếu khác) và tự sinh tuần học Thứ Hai → Thứ Bảy
INSERT INTO school_years (name, start_date, end_date, is_active) VALUES ('2026-2027', '2026-09-07', '2027-05-29', TRUE)
ON CONFLICT (name) DO NOTHING;
INSERT INTO weeks (school_year_id, week_number, start_date, end_date)
SELECT y.id, g.n + 1, y.start_date + g.n * 7, y.start_date + g.n * 7 + 5
FROM school_years y, generate_series(0, ((DATE '2027-05-29' - DATE '2026-09-07') / 7)) AS g(n)
WHERE y.name = '2026-2027'
ON CONFLICT (school_year_id, week_number) DO NOTHING;

-- ===== 19 LỚP NĂM HỌC 2026–2027 (GVCN gán sau trong Quản trị) =====
INSERT INTO classes (school_year_id, class_name, grade)
SELECT y.id, v.n, substr(v.n,1,1)::smallint
FROM school_years y, (VALUES ('6A'),('6B'),('6C'),('6D'),('6E'),('7A'),('7B'),('7C'),('7D'),('7E'),
  ('8A'),('8B'),('8C'),('8D'),('9A'),('9B'),('9C'),('9D'),('9E')) AS v(n)
WHERE y.name = '2026-2027'
ON CONFLICT (school_year_id, class_name) DO NOTHING;

-- ===== 19 LỚP NĂM HỌC 2026–2027 (GVCN gán sau trong Quản trị) =====
INSERT INTO classes (school_year_id, class_name, grade)
SELECT y.id, v.n, substr(v.n,1,1)::smallint
FROM school_years y, (VALUES ('6A'),('6B'),('6C'),('6D'),('6E'),('7A'),('7B'),('7C'),('7D'),('7E'),
  ('8A'),('8B'),('8C'),('8D'),('9A'),('9B'),('9C'),('9D'),('9E')) AS v(n)
WHERE y.name = '2026-2027'
ON CONFLICT (school_year_id, class_name) DO NOTHING;

-- ===== DANH MỤC TIÊU CHÍ (Quy chế thi đua nề nếp 2025–2026 & Quy định sổ TDTH) =====
INSERT INTO criteria_groups (code, name, sort_order) VALUES
  ('VS', 'I. Vệ sinh lớp học', 1),
  ('SHDG', 'II. Sinh hoạt đầu giờ', 2),
  ('YT', 'III. Ý thức học sinh', 3),
  ('CC', 'IV. Chuyên cần', 4),
  ('KH', 'V. Các yêu cầu khác', 5),
  ('TDTH', 'Trừ trực tiếp trên tiết học (sổ TDTH)', 6),
  ('PH', 'VI. Ghi sổ TDTH để phối hợp – không trừ điểm', 7)
ON CONFLICT (code) DO NOTHING;

INSERT INTO criteria (group_id, code, name, calculation_type, deduction_rate, min_deduction, max_deduction, unit, max_per_session, requires_evidence, effective_from, note, source, gvbm_can_record)
SELECT g.id, v.code, v.name, v.calc, v.rate, v.mn, v.mx, v.unit, v.cap, v.ev, DATE '2025-08-21', v.note, v.src, v.gv
FROM (VALUES
  ('VS', 'VS-01', 'Kiếng dơ như không lau', 'per_session', 0.25::numeric, NULL::numeric, NULL::numeric, 'buổi', NULL::numeric, true, 'Tạm tính theo buổi (chờ nhà trường xác nhận)', 'QC_NENEP', false),
  ('VS', 'VS-02', 'Không trực nhật', 'per_session', 5::numeric, NULL::numeric, NULL::numeric, 'buổi', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('VS', 'VS-03', 'Trực nhật không sạch', 'range', 0::numeric, 1::numeric, 5::numeric, 'buổi', NULL::numeric, true, 'Từ 1 đến 5 điểm tùy mức độ', 'QC_NENEP', false),
  ('VS', 'VS-04', 'Không hốt rác khi trực nhật', 'per_session', 1::numeric, NULL::numeric, NULL::numeric, 'buổi', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('VS', 'VS-05', 'Không đổ rác', 'per_session', 0.5::numeric, NULL::numeric, NULL::numeric, 'buổi', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('VS', 'VS-06', 'Không bình bông, khăn trải bàn, khăn lau bảng', 'per_item', 0.5::numeric, NULL::numeric, NULL::numeric, 'loại', 1.5::numeric, true, 'Số lượng = số loại thiếu', 'QC_NENEP', false),
  ('SHDG', 'SH-01', 'Không ra xếp hàng', 'per_student', 0.5::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('SHDG', 'SH-02', 'Mất trật tự đầu giờ', 'stepped', 1::numeric, NULL::numeric, NULL::numeric, 'lần nhắc', 3::numeric, false, 'Nhắc 1/2/3 lần trừ 1/2/3 điểm; tối đa 3 điểm/buổi; chỉ trừ khi không có GVCN trên lớp', 'QC_NENEP', false),
  ('YT', 'YT-01', 'Nói tục, chửi thề', 'per_occurrence', 2::numeric, NULL::numeric, NULL::numeric, 'lượt (HS × lần)', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('YT', 'YT-02A', 'Hớt trọc hai bên, chấn tóc, lông mày', 'per_student', 3::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, true, 'Trừ 1 lần/học sinh', 'QC_NENEP', false),
  ('YT', 'YT-02B', 'Tóc dài, nhuộm; thoa son, sơn móng; nam uốn tóc, xỏ khuyên tai', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, true, 'Trừ mỗi buổi đến khi khắc phục', 'QC_NENEP', false),
  ('YT', 'YT-03', 'Dép/giày không đúng quy định, không mang dép', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, 'Cho phép dép kẹp quai hậu', 'QC_NENEP', true),
  ('YT', 'YT-04', 'Quần áo không đúng quy định (bó, trễ, áo khoác…)', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', true),
  ('YT', 'YT-05', 'Vào lớp muộn (sau trống 15 phút), kể cả muộn tiết GVBM ghi', 'per_student', 0.5::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', true),
  ('YT', 'YT-06', 'Không bỏ áo vào trong quần, không đeo khăn quàng, thẻ học sinh', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, 'Trừ 1 điểm/học sinh/lần; kể cả trong tiết học GVBM ghi sổ TDTH', 'QC_NENEP', true),
  ('YT', 'YT-07', 'Đổ rác không đúng nơi quy định', 'per_occurrence', 5::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('YT', 'YT-08', 'Xả rác trong khuôn viên trường', 'per_occurrence', 2::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('YT', 'YT-09', 'Ăn, mua, mang quà bánh, nước uống trong trường', 'per_occurrence', 1::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, 'Được mang nước đóng chai, sữa hộp, bình nước', 'QC_NENEP', false),
  ('YT', 'YT-10', 'Mang điện thoại, thiết bị điện tử thông minh', 'per_occurrence', 2::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('YT', 'YT-11', 'Mang/đánh bài, chơi trò ăn thua trong trường', 'per_student', 2::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('YT', 'YT-12A', 'Đánh nhau (trực tiếp), trong và ngoài trường', 'per_student', 10::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('YT', 'YT-12B', 'Cổ vũ đánh nhau', 'per_student', 5::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('YT', 'YT-13', 'Rượu, bia, thuốc lá (kể cả điện tử), chất kích thích', 'per_student', 5::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('YT', 'YT-14', 'Vi phạm quy chế thi, kiểm tra', 'per_student', 2::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, 'Khi thầy cô phê vào sổ TDTH', 'TDTH_GHI', true),
  ('YT', 'YT-15', 'Leo/chạy trên bàn, vẽ/đạp tường, đổ nước/khạc nhổ từ trên xuống', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('CC', 'CC-01', 'Nghỉ học có phép', 'per_student', 0.5::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, 'Không đúng như xin phép → tính như gian lận', 'QC_NENEP', false),
  ('CC', 'CC-02', 'Nghỉ học không phép', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('CC', 'CC-03', 'Bỏ giờ có phép', 'per_student', 0.25::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', false),
  ('CC', 'CC-04', 'Bỏ giờ không phép', 'per_student', 1::numeric, NULL::numeric, NULL::numeric, 'học sinh', NULL::numeric, false, NULL, 'QC_NENEP', true),
  ('KH', 'KH-21', 'Gian lận trong thi đua', 'multiplier', 2::numeric, NULL::numeric, NULL::numeric, 'hệ số', NULL::numeric, true, 'Trừ gấp 2 lần điểm của lỗi bị gian lận', 'QC_NENEP', false),
  ('KH', 'KH-22', 'Không trực tuần', 'fixed', 7::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, true, NULL, 'QC_NENEP', false),
  ('KH', 'KH-23', 'Trực tuần không sạch hoặc không hốt rác', 'range', 0::numeric, 1::numeric, 5::numeric, 'lần', NULL::numeric, true, 'Tính khi trống vào đầu giờ 15 phút', 'QC_NENEP', false),
  ('TDTH', 'TT-01', 'Bàn GV, bàn ghế HS không gọn gàng', 'range', 0::numeric, 0::numeric, 0.25::numeric, 'tiết', NULL::numeric, false, 'Trừ tối đa 0,25 vào điểm tiết', 'TDTH_TRU_TIET', false),
  ('TDTH', 'TT-02', 'Vệ sinh trong tiết chưa đảm bảo; chổi, đồ hốt rác không gọn', 'range', 0::numeric, 0::numeric, 0.5::numeric, 'tiết', NULL::numeric, false, 'Trừ tối đa 0,5 vào điểm tiết', 'TDTH_TRU_TIET', false),
  ('PH', 'PH-01', 'Mất trật tự trong tiết học', 'fixed', 0::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, NULL, 'TDTH_PHOI_HOP', true),
  ('PH', 'PH-02', 'Thiếu đồ dùng học tập', 'fixed', 0::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, NULL, 'TDTH_PHOI_HOP', true),
  ('PH', 'PH-03', 'Không học bài cũ, không làm bài ở nhà', 'fixed', 0::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, NULL, 'TDTH_PHOI_HOP', true),
  ('PH', 'PH-04', 'Vi phạm ý thức trong tiết (nói tục, điện thoại, đánh nhau, vô lễ)', 'fixed', 0::numeric, NULL::numeric, NULL::numeric, 'lần', NULL::numeric, false, 'Chỉ ghi để phối hợp giáo dục', 'TDTH_PHOI_HOP', true)
) AS v(grp, code, name, calc, rate, mn, mx, unit, cap, ev, note, src, gv)
JOIN criteria_groups g ON g.code = v.grp
ON CONFLICT (code) DO NOTHING;

-- ===================== CẬP NHẬT GỘP SẴN (1.2, 1.3) =====================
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

-- =====================================================================
--  CẬP NHẬT 1.4 – ĐỘI VIÊN SỐ (Supabase › SQL Editor › dán › Run)
--  Cần chạy sau 1.3. Chạy lại nhiều lần không sao.
--  Nhập TKB theo mẫu trường: tên giáo viên trên TKB, môn không chấm sổ TDTH.
-- =====================================================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS short_name VARCHAR(150);
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS graded BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE subjects SET graded = FALSE WHERE subject_name IN ('Sinh hoạt dưới cờ', 'Sinh hoạt lớp');
SELECT 'Cập nhật 1.4 xong' AS ket_qua;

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

SELECT 'Cập nhật 1.5 xong' AS ket_qua,
       (SELECT count(*) FROM pg_extension WHERE extname = 'pg_cron') AS da_bat_pg_cron;

-- Sửa tài khoản "mồ côi": đã có trong Authentication nhưng chưa có hồ sơ (đăng ký lúc máy chủ chưa đủ bảng)
INSERT INTO profiles (id, full_name, username, status)
SELECT u.id, COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
       COALESCE(u.raw_user_meta_data->>'username', split_part(u.email, '@', 1)), 'pending'
  FROM auth.users u LEFT JOIN profiles p ON p.id = u.id
 WHERE p.id IS NULL
ON CONFLICT DO NOTHING;

-- ===== Cập nhật 1.6: Quên mật khẩu =====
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


-- ===== Cập nhật 1.7 =====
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


-- ===== Cập nhật 1.8: thông báo kế hoạch, góp ý =====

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

