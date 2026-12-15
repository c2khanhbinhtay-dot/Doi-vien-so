import type { CalcType, CriterionSource } from './data/criteria';

export type Role = 'admin' | 'ldt' | 'gvcn' | 'gvbm' | 'codo' | 'bcs';

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Tổng phụ trách Đội (Admin)',
  ldt: 'Liên đội trưởng',
  gvcn: 'Giáo viên chủ nhiệm',
  gvbm: 'Giáo viên bộ môn',
  codo: 'Cờ đỏ',
  bcs: 'Ban cán sự lớp',
};

export interface SchoolYear { id: string; name: string; start_date: string; end_date: string; is_active: boolean }
export interface Week { id: string; school_year_id: string; week_number: number; start_date: string; end_date: string; locked: boolean }
export interface ClassRow { id: string; school_year_id: string; class_name: string; grade: number; homeroom_teacher_id: string | null; active: boolean }
export interface Student { id: string; class_id: string; full_name: string; code?: string | null; gender?: string | null; active: boolean }
export interface Subject { id: string; subject_name: string; graded?: boolean }
export interface Profile { id: string; full_name: string; username: string; phone?: string | null; short_name?: string | null; status: 'pending' | 'active' | 'disabled'; created_at?: string }
export interface UserRole { id?: string; user_id: string; role: Role }
export type AssignmentType = 'gvcn' | 'gvbm' | 'codo' | 'bcs';
export interface ClassAssignment {
  id: string; user_id: string; class_id: string; assignment_type: AssignmentType;
  weekday: number | null; session: Session | null; valid_from: string; valid_to: string | null;
}
export type Session = 'sang' | 'chieu';
export const SESSION_LABEL: Record<Session, string> = { sang: 'Buổi sáng', chieu: 'Buổi chiều' };

export interface Timetable {
  id: string; class_id: string; teacher_id: string; subject_id: string;
  weekday: number; session: Session; period_number: number; effective_from: string; effective_to: string | null;
}
export interface CriteriaGroup { id: string; code: string; name: string; sort_order: number }
export interface Criterion {
  id: string; group_id: string; code: string; name: string; calculation_type: CalcType;
  deduction_rate: number; min_deduction: number | null; max_deduction: number | null;
  unit: string; max_per_session: number | null; requires_evidence: boolean; active: boolean;
  effective_from: string; effective_to: string | null; note: string | null; source: CriterionSource;
  gvbm_can_record?: boolean;
  /** Cột trong mẫu Tổng hợp thi đua tuần (xem REPORT_COLUMNS) */
  report_col?: string | null;
}
export type RecordStatus = 'draft' | 'submitted' | 'under_review' | 'disputed' | 'approved' | 'rejected' | 'locked';
export const STATUS_LABEL: Record<RecordStatus, string> = {
  draft: 'Bản nháp', submitted: 'Đã gửi', under_review: 'Đang xem xét', disputed: 'Có giải trình',
  approved: 'Đã xác nhận', rejected: 'Không chấp nhận', locked: 'Đã khóa kỳ',
};
export interface DisciplineRecord {
  id: string; class_id: string; student_id: string | null; criterion_id: string; recorded_by: string;
  occurrence_date: string; session: Session; quantity: number; chosen_value: number | null;
  base_record_id: string | null; unit_deduction: number; total_deduction: number;
  description: string | null; source: 'codo' | 'gvbm' | 'admin'; lesson_record_id: string | null;
  status: RecordStatus; created_at: string; reviewed_by?: string | null; reviewed_at?: string | null;
}
export type LessonStatus = 'pending' | 'graded' | 'cancelled' | 'not_held';
export const LESSON_STATUS_LABEL: Record<LessonStatus, string> = {
  pending: 'Chưa chấm', graded: 'Đã chấm', cancelled: 'Tiết hủy', not_held: 'Không tổ chức',
};
export interface LessonRecord {
  id: string; class_id: string; teacher_id: string; subject_id: string; timetable_id: string | null;
  lesson_date: string; session: Session; period_number: number; score: number; status: LessonStatus;
  is_counted: boolean; strengths: string | null; weaknesses: string | null; recommendation: string | null;
  submitted_at: string | null; created_at: string;
}
export interface Appeal {
  id: string; record_type: 'discipline' | 'lesson'; record_id: string; class_id: string;
  submitted_by: string; reason: string; proposed_score: number | null;
  status: 'pending' | 'accepted' | 'rejected'; resolution: string | null; resolved_by: string | null;
  resolved_at: string | null; created_at: string;
}
export interface Evidence { id: string; record_type: string; record_id: string; file_path: string; uploaded_by: string; created_at: string }
export interface SelfReport {
  id: string; class_id: string; report_date: string; report_type: 'nenep' | 'vesinh' | 'trucnhat' | 'hoatdong' | 'dexuat';
  content: string; self_score: number | null; created_by: string; status: 'submitted' | 'seen'; created_at: string;
}
export interface WeeklyReportContent { uu_diem: string; khuyet_diem: string; ket_qua: string; de_xuat: string; nhiem_vu: string }
export interface WeeklyReport {
  id: string; week_id: string; draft: WeeklyReportContent | null; content: WeeklyReportContent | null;
  status: 'draft' | 'edited' | 'approved'; created_by: string | null; approved_by: string | null;
  approved_at: string | null; updated_at: string;
}
export interface Plan { id: string; title: string; start_date: string; end_date: string | null; content: string | null; owner_name: string | null; progress: number; created_by: string; created_at: string }
export interface Contribution { id: string; content: string; category: string; status: 'new' | 'processing' | 'done'; response: string | null; created_by: string; created_at: string }
export interface Notification { id: string; user_id: string; title: string; body: string | null; is_read: boolean; created_at: string }
export interface AuditLog { id: string; user_id: string | null; action: string; table_name: string; record_id: string | null; old_data: unknown; new_data: unknown; created_at: string }
export interface ScoringConfig { id: string; config_key: string; config_value: { value: number | string | null; note?: string }; effective_from: string }
export interface ScoreSummary {
  id: string; class_id: string; period_type: 'week' | 'month'; period_start: string; period_end: string;
  discipline_total: number; nenep_score: number; lesson_score_sum: number; lesson_count: number;
  lesson_average: number | null; tdth_score: number | null; total_score: number | null;
  missing_lesson_count: number; ranking: number | null; status: string; calculated_at: string;
}

export interface BonusPoint { id: string; class_id: string; week_start: string; kind: 'dac_thu' | 'cong'; points: number; reason: string | null; created_by: string; created_at: string }
export interface StudentPrivate { id: string; student_id: string; dob: string | null; address: string | null; phone: string | null; ma_dinh_danh?: string | null }
