// Danh mục tiêu chí theo Quy chế thi đua nề nếp lớp năm học 2025–2026 (21/8/2025)
// và Quy định chấm điểm sổ TDTH (21/8/2025). Nguồn duy nhất: file này sinh ra cả dữ liệu
// dùng thử lẫn SQL seed cho Supabase (scripts/gen-seed.mjs).

export type CalcType =
  | 'per_student' | 'per_occurrence' | 'per_session' | 'per_item'
  | 'fixed' | 'range' | 'stepped' | 'multiplier' | 'manual';

export type CriterionSource = 'QC_NENEP' | 'TDTH_GHI' | 'TDTH_TRU_TIET' | 'TDTH_PHOI_HOP';

export interface CriterionSeed {
  group: string; code: string; name: string; calc: CalcType; rate: number;
  min?: number; max?: number; unit: string; cap?: number; evidence?: boolean;
  note?: string; source: CriterionSource;
  /** GVBM được ghi lỗi này trong sổ TDTH */
  gvbm?: boolean;
  /** Cột trong mẫu Tổng hợp thi đua tuần */
  col?: string;
}

export const CRITERIA_GROUPS: { code: string; name: string; order: number }[] = [
  { code: 'VS', name: 'I. Vệ sinh lớp học', order: 1 },
  { code: 'SHDG', name: 'II. Sinh hoạt đầu giờ', order: 2 },
  { code: 'YT', name: 'III. Ý thức học sinh', order: 3 },
  { code: 'CC', name: 'IV. Chuyên cần', order: 4 },
  { code: 'KH', name: 'V. Các yêu cầu khác', order: 5 },
  { code: 'TDTH', name: 'Trừ trực tiếp trên tiết học (sổ TDTH)', order: 6 },
  { code: 'PH', name: 'VI. Ghi sổ TDTH để phối hợp – không trừ điểm', order: 7 },
];

export const CRITERIA: CriterionSeed[] = [
  { group: 'VS', code: 'VS-01', name: 'Kiếng dơ như không lau', calc: 'per_session', rate: 0.25, unit: 'buổi', evidence: true, note: 'Tạm tính theo buổi (chờ nhà trường xác nhận)', source: 'QC_NENEP', col: 'KIENG' },
  { group: 'VS', code: 'VS-02', name: 'Không trực nhật', calc: 'per_session', rate: 5, unit: 'buổi', evidence: true, source: 'QC_NENEP', col: 'TRUC' },
  { group: 'VS', code: 'VS-03', name: 'Trực nhật không sạch', calc: 'range', rate: 0, min: 1, max: 5, unit: 'buổi', evidence: true, note: 'Từ 1 đến 5 điểm tùy mức độ', source: 'QC_NENEP', col: 'TRUC' },
  { group: 'VS', code: 'VS-04', name: 'Không hốt rác khi trực nhật', calc: 'per_session', rate: 1, unit: 'buổi', evidence: true, source: 'QC_NENEP', col: 'TRUC' },
  { group: 'VS', code: 'VS-05', name: 'Không đổ rác', calc: 'per_session', rate: 0.5, unit: 'buổi', evidence: true, source: 'QC_NENEP', col: 'TRUC' },
  { group: 'VS', code: 'VS-06', name: 'Không bình bông, khăn trải bàn, khăn lau bảng', calc: 'per_item', rate: 0.5, unit: 'loại', cap: 1.5, evidence: true, note: 'Số lượng = số loại thiếu', source: 'QC_NENEP', col: 'TRUC' },

  { group: 'SHDG', code: 'SH-01', name: 'Không ra xếp hàng', calc: 'per_student', rate: 0.5, unit: 'học sinh', source: 'QC_NENEP', col: 'DAUGIO' },
  { group: 'SHDG', code: 'SH-02', name: 'Mất trật tự đầu giờ', calc: 'stepped', rate: 1, cap: 3, unit: 'lần nhắc', note: 'Nhắc 1/2/3 lần trừ 1/2/3 điểm; tối đa 3 điểm/buổi; chỉ trừ khi không có GVCN trên lớp', source: 'QC_NENEP', col: 'DAUGIO' },

  { group: 'YT', code: 'YT-01', name: 'Nói tục, chửi thề', calc: 'per_occurrence', rate: 2, unit: 'lượt (HS × lần)', source: 'QC_NENEP', col: 'YTHUC' },
  { group: 'YT', code: 'YT-02A', name: 'Hớt trọc hai bên, chấn tóc, lông mày', calc: 'per_student', rate: 3, unit: 'học sinh', evidence: true, note: 'Trừ 1 lần/học sinh', source: 'QC_NENEP', col: 'DAUTOC' },
  { group: 'YT', code: 'YT-02B', name: 'Tóc dài, nhuộm; thoa son, sơn móng; nam uốn tóc, xỏ khuyên tai', calc: 'per_student', rate: 1, unit: 'học sinh', evidence: true, note: 'Trừ mỗi buổi đến khi khắc phục', source: 'QC_NENEP', col: 'DAUTOC' },
  { group: 'YT', code: 'YT-03', name: 'Dép/giày không đúng quy định, không mang dép', calc: 'per_student', rate: 1, unit: 'học sinh', note: 'Cho phép dép kẹp quai hậu', source: 'QC_NENEP', gvbm: true, col: 'QUANAO' },
  { group: 'YT', code: 'YT-04', name: 'Quần áo không đúng quy định (bó, trễ, áo khoác…)', calc: 'per_student', rate: 1, unit: 'học sinh', source: 'QC_NENEP', gvbm: true, col: 'QUANAO' },
  { group: 'YT', code: 'YT-05', name: 'Vào lớp muộn (sau trống 15 phút), kể cả muộn tiết GVBM ghi', calc: 'per_student', rate: 0.5, unit: 'học sinh', source: 'QC_NENEP', gvbm: true, col: 'DIMUON' },
  { group: 'YT', code: 'YT-06', name: 'Không bỏ áo vào trong quần, không đeo khăn quàng, thẻ học sinh', calc: 'per_student', rate: 1, unit: 'học sinh', note: 'Trừ 1 điểm/học sinh/lần; kể cả trong tiết học GVBM ghi sổ TDTH', source: 'QC_NENEP', gvbm: true, col: 'QUANAO' },
  { group: 'YT', code: 'YT-07', name: 'Đổ rác không đúng nơi quy định', calc: 'per_occurrence', rate: 5, unit: 'lần', evidence: true, source: 'QC_NENEP', col: 'DORAC' },
  { group: 'YT', code: 'YT-08', name: 'Xả rác trong khuôn viên trường', calc: 'per_occurrence', rate: 2, unit: 'lần', source: 'QC_NENEP', col: 'XARAC' },
  { group: 'YT', code: 'YT-09', name: 'Ăn, mua, mang quà bánh, nước uống trong trường', calc: 'per_occurrence', rate: 1, unit: 'lần', note: 'Được mang nước đóng chai, sữa hộp, bình nước', source: 'QC_NENEP', col: 'ANQUA' },
  { group: 'YT', code: 'YT-10', name: 'Mang điện thoại, thiết bị điện tử thông minh', calc: 'per_occurrence', rate: 2, unit: 'lần', source: 'QC_NENEP', col: 'DIENTHOAI' },
  { group: 'YT', code: 'YT-11', name: 'Mang/đánh bài, chơi trò ăn thua trong trường', calc: 'per_student', rate: 2, unit: 'học sinh', source: 'QC_NENEP', col: 'DANHBAI' },
  { group: 'YT', code: 'YT-12A', name: 'Đánh nhau (trực tiếp), trong và ngoài trường', calc: 'per_student', rate: 10, unit: 'học sinh', evidence: true, source: 'QC_NENEP', col: 'DANHNHAU' },
  { group: 'YT', code: 'YT-12B', name: 'Cổ vũ đánh nhau', calc: 'per_student', rate: 5, unit: 'học sinh', evidence: true, source: 'QC_NENEP', col: 'DANHNHAU' },
  { group: 'YT', code: 'YT-13', name: 'Rượu, bia, thuốc lá (kể cả điện tử), chất kích thích', calc: 'per_student', rate: 5, unit: 'học sinh', evidence: true, source: 'QC_NENEP', col: 'DAODUC' },
  { group: 'YT', code: 'YT-14', name: 'Vi phạm quy chế thi, kiểm tra', calc: 'per_student', rate: 2, unit: 'học sinh', note: 'Khi thầy cô phê vào sổ TDTH', source: 'TDTH_GHI', gvbm: true, col: 'GLTHI' },
  { group: 'YT', code: 'YT-15', name: 'Leo/chạy trên bàn, vẽ/đạp tường, đổ nước/khạc nhổ từ trên xuống', calc: 'per_student', rate: 1, unit: 'học sinh', source: 'QC_NENEP', col: 'YTHUC' },

  { group: 'CC', code: 'CC-01', name: 'Nghỉ học có phép', calc: 'per_student', rate: 0.5, unit: 'học sinh', note: 'Không đúng như xin phép → tính như gian lận', source: 'QC_NENEP', col: 'CC_P' },
  { group: 'CC', code: 'CC-02', name: 'Nghỉ học không phép', calc: 'per_student', rate: 1, unit: 'học sinh', source: 'QC_NENEP', col: 'CC_K' },
  { group: 'CC', code: 'CC-03', name: 'Bỏ giờ có phép', calc: 'per_student', rate: 0.25, unit: 'học sinh', source: 'QC_NENEP', col: 'BOGIO_P' },
  { group: 'CC', code: 'CC-04', name: 'Bỏ giờ không phép', calc: 'per_student', rate: 1, unit: 'học sinh', source: 'QC_NENEP', gvbm: true, col: 'BOGIO_K' },

  { group: 'KH', code: 'KH-21', name: 'Gian lận trong thi đua', calc: 'multiplier', rate: 2, unit: 'hệ số', evidence: true, note: 'Trừ gấp 2 lần điểm của lỗi bị gian lận', source: 'QC_NENEP', col: 'GLTD' },
  { group: 'KH', code: 'KH-22', name: 'Không trực tuần', calc: 'fixed', rate: 7, unit: 'lần', evidence: true, source: 'QC_NENEP', col: 'TRUC' },
  { group: 'KH', code: 'KH-23', name: 'Trực tuần không sạch hoặc không hốt rác', calc: 'range', rate: 0, min: 1, max: 5, unit: 'lần', evidence: true, note: 'Tính khi trống vào đầu giờ 15 phút', source: 'QC_NENEP', col: 'TRUC' },

  { group: 'TDTH', code: 'TT-01', name: 'Bàn GV, bàn ghế HS không gọn gàng', calc: 'range', rate: 0, min: 0, max: 0.25, unit: 'tiết', note: 'Trừ tối đa 0,25 vào điểm tiết', source: 'TDTH_TRU_TIET' },
  { group: 'TDTH', code: 'TT-02', name: 'Vệ sinh trong tiết chưa đảm bảo; chổi, đồ hốt rác không gọn', calc: 'range', rate: 0, min: 0, max: 0.5, unit: 'tiết', note: 'Trừ tối đa 0,5 vào điểm tiết', source: 'TDTH_TRU_TIET' },

  { group: 'PH', code: 'PH-01', name: 'Mất trật tự trong tiết học', calc: 'fixed', rate: 0, unit: 'lần', source: 'TDTH_PHOI_HOP', gvbm: true },
  { group: 'PH', code: 'PH-02', name: 'Thiếu đồ dùng học tập', calc: 'fixed', rate: 0, unit: 'lần', source: 'TDTH_PHOI_HOP', gvbm: true },
  { group: 'PH', code: 'PH-03', name: 'Không học bài cũ, không làm bài ở nhà', calc: 'fixed', rate: 0, unit: 'lần', source: 'TDTH_PHOI_HOP', gvbm: true },
  { group: 'PH', code: 'PH-04', name: 'Vi phạm ý thức trong tiết (nói tục, điện thoại, đánh nhau, vô lễ)', calc: 'fixed', rate: 0, unit: 'lần', note: 'Chỉ ghi để phối hợp giáo dục', source: 'TDTH_PHOI_HOP', gvbm: true },
];

/** Các cột lỗi của mẫu "Tổng hợp thi đua tuần" của nhà trường (theo thứ tự cột C → W) */
export const REPORT_COLUMNS: { key: string; label: string; col: string }[] = [
  { key: 'CC_P', label: 'Chuyên cần – có phép', col: 'C' }, { key: 'CC_K', label: 'Chuyên cần – không phép', col: 'D' },
  { key: 'KIENG', label: 'Lau kiếng', col: 'E' }, { key: 'TRUC', label: 'Trực nhật / trực tuần', col: 'F' },
  { key: 'YTHUC', label: 'Ý thức', col: 'G' }, { key: 'QUANAO', label: 'Quần áo', col: 'H' }, { key: 'DAUTOC', label: 'Đầu tóc', col: 'I' },
  { key: 'DIMUON', label: 'Đi muộn', col: 'J' }, { key: 'BOGIO_P', label: 'Bỏ giờ – có phép', col: 'K' }, { key: 'BOGIO_K', label: 'Bỏ giờ – không phép', col: 'L' },
  { key: 'DAUGIO', label: 'Đầu giờ', col: 'M' }, { key: 'DAODUC', label: 'Đạo đức', col: 'N' }, { key: 'DANHNHAU', label: 'Đánh nhau', col: 'O' },
  { key: 'DANHBAI', label: 'Đánh bài', col: 'P' }, { key: 'GLTHI', label: 'Gian lận thi – kiểm tra', col: 'Q' }, { key: 'DORAC', label: 'Đổ rác', col: 'R' },
  { key: 'XARAC', label: 'Xả rác', col: 'S' }, { key: 'CAYXANH', label: 'Cây xanh', col: 'T' }, { key: 'ANQUA', label: 'Ăn quà, bánh', col: 'U' },
  { key: 'DIENTHOAI', label: 'Điện thoại', col: 'V' }, { key: 'GLTD', label: 'Gian lận thi đua', col: 'W' },
];
