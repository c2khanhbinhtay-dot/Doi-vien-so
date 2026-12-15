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
