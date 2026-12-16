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
