// Dựng nội dung báo cáo (bảng xếp hạng, nhận xét tuần) từ dữ liệu đã xác nhận.
import type { Core } from './app';
import { getTdthFactor, computeMonthScores, computePeriodScores, fmt, round, sortByRank, OFFICIAL_STATUSES, type ClassScore } from './scoring';
import type { BonusPoint, DisciplineRecord, LessonRecord, Plan, Week, WeeklyReportContent } from '../types';
import type { DocModel } from './export';
import { viDate, todayVN } from './dates';
import { weekLabel } from '../components/WeekPicker';

export function weekRankingDoc(core: Core, w: Week, scores: ClassScore[], disc: DisciplineRecord[], lessons: LessonRecord[]): DocModel {
  const rows = sortByRank(scores);
  const crit = (id: string) => core.criteria.find(c => c.id === id);
  const cn = (id: string) => core.classes.find(c => c.id === id)?.class_name ?? '';
  const official = disc.filter(d => (OFFICIAL_STATUSES as readonly string[]).includes(d.status) && d.total_deduction > 0)
    .sort((a, b) => cn(a.class_id).localeCompare(cn(b.class_id), 'vi', { numeric: true }) || a.occurrence_date.localeCompare(b.occurrence_date));
  const graded = lessons.filter(l => l.status === 'graded');
  return {
    title: 'Bảng tổng hợp thi đua nề nếp', subtitle: `${weekLabel(w)} – năm học ${core.year?.name ?? ''}${w.locked ? '' : ' (tạm tính, chưa khóa tuần)'}`,
    landscape: true, signers: ['NGƯỜI TỔNG HỢP', 'TỔNG PHỤ TRÁCH ĐỘI'],
    sections: [
      { heading: 'I. Bảng xếp hạng', sheetName: 'Xep hang', table: {
        columns: [{ header: 'Hạng', width: 7, align: 'center' }, { header: 'Lớp', width: 8, align: 'center' }, { header: 'Điểm trừ nề nếp', width: 11, numeric: true }, { header: 'Điểm nề nếp', width: 11, numeric: true },
          { header: 'Số tiết đã chấm', width: 10, align: 'center' }, { header: 'TB TDTH', width: 10, numeric: true }, { header: `TDTH × ${getTdthFactor()}`, width: 10, numeric: true }, { header: 'Điểm đặc thù', width: 9, numeric: true }, { header: 'Điểm cộng', width: 9, numeric: true }, { header: 'Tổng điểm tuần', width: 12, numeric: true }, { header: 'Tiết chưa chấm', width: 10, align: 'center' }],
        rows: rows.map(s => [s.rank ?? '—', s.class_name, s.discipline_total, s.nenep_score, s.lesson_count, s.lesson_average, s.tdth_score, s.dac_thu || null, s.cong || null, s.total, s.missing_count]),
      } },
      { paragraphs: [`Công thức: Điểm tuần = ${core.configs.find(c => c.config_key === 'diem_nen_tuan')?.config_value.value ?? 100} − tổng điểm trừ nề nếp đã xác nhận + (Σ điểm tiết đã chấm ÷ số tiết đã chấm) × ${getTdthFactor()} + điểm đặc thù + điểm cộng. Lớp bằng điểm xếp đồng hạng. Tiết chưa chấm, tiết hủy không tính vào mẫu số.`] },
      { heading: 'II. Chi tiết vi phạm đã xác nhận', sheetName: 'Chi tiet vi pham', table: {
        columns: [{ header: 'Lớp', width: 7, align: 'center' }, { header: 'Ngày', width: 10, align: 'center' }, { header: 'Mã', width: 8 }, { header: 'Nội dung vi phạm', width: 40 }, { header: 'SL', width: 6, align: 'center' }, { header: 'Điểm trừ', width: 9, numeric: true }],
        rows: official.map(d => [cn(d.class_id), viDate(d.occurrence_date), crit(d.criterion_id)?.code ?? '', crit(d.criterion_id)?.name ?? '', d.quantity, d.total_deduction]),
      } },
      { heading: 'III. Sổ theo dõi tiết học theo lớp', sheetName: 'So TDTH', table: {
        columns: [{ header: 'Lớp', width: 8, align: 'center' }, { header: 'Tổng điểm tiết', width: 12, numeric: true }, { header: 'Số tiết đã chấm', width: 12, align: 'center' }, { header: 'Điểm TB', width: 10, numeric: true }, { header: 'Tiết dưới 8 điểm', width: 12, align: 'center' }],
        rows: core.classes.map(c => { const g = graded.filter(l => l.class_id === c.id); const sum = g.reduce((a, l) => a + Number(l.score), 0); return [c.class_name, sum, g.length, g.length ? sum / g.length : null, g.filter(l => l.score < 8).length]; }),
      } },
    ],
  };
}

export function monthRankingDoc(core: Core, label: string, weeks: Week[], disc: DisciplineRecord[], lessons: LessonRecord[], base: number, bonuses: BonusPoint[] = []): DocModel {
  const rows = sortByRank(computeMonthScores({ classes: core.classes, discipline: disc, lessons, weeks, base, bonuses }));
  return {
    title: 'Bảng tổng hợp thi đua tháng', subtitle: `${label} – năm học ${core.year?.name ?? ''}`, landscape: true, signers: ['NGƯỜI TỔNG HỢP', 'TỔNG PHỤ TRÁCH ĐỘI'],
    sections: [{ heading: 'Bảng xếp hạng tháng (điểm tháng = trung bình điểm các tuần)', sheetName: 'Xep hang thang', table: {
      columns: [{ header: 'Hạng', width: 7, align: 'center' }, { header: 'Lớp', width: 8, align: 'center' }, ...weeks.map(w => ({ header: `Tuần ${w.week_number}`, width: 10, numeric: true })),
        { header: 'Tổng trừ NN', width: 10, numeric: true }, { header: `TDTH tháng ×${getTdthFactor()}`, width: 11, numeric: true }, { header: 'Điểm tháng', width: 11, numeric: true }],
      rows: rows.map(r => [r.rank ?? '—', r.class_name, ...r.week_totals, r.discipline_total, r.tdth_month, r.total]),
    } }],
  };
}

/** Sinh dự thảo nhận xét tuần CHỈ từ số liệu đã xác nhận (không suy đoán). */
export function draftWeeklyReport(core: Core, w: Week, cur: { discipline: DisciplineRecord[]; lessons: LessonRecord[]; bonuses?: BonusPoint[] }, prev: { discipline: DisciplineRecord[]; lessons: LessonRecord[]; bonuses?: BonusPoint[] } | null, prevWeek: Week | null, base: number, plans: Plan[]): WeeklyReportContent {
  const s = computePeriodScores({ classes: core.classes, ...cur, from: w.start_date, to: w.end_date, base });
  const ranked = sortByRank(s).filter(x => x.rank !== null);
  const off = cur.discipline.filter(d => (OFFICIAL_STATUSES as readonly string[]).includes(d.status) && d.total_deduction > 0);
  const disputed = cur.discipline.filter(d => d.status === 'disputed').length;
  const graded = cur.lessons.filter(l => l.status === 'graded');
  const tdth = graded.length ? (graded.reduce((a, l) => a + Number(l.score), 0) / graded.length) * getTdthFactor() : null;
  const missing = cur.lessons.filter(l => l.status === 'pending' && l.lesson_date <= todayVN()).length;
  const groupTotals = core.groups.map(g => ({ g, n: off.filter(d => core.criteria.find(c => c.id === d.criterion_id)?.group_id === g.id).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  const critCount = new Map<string, number>(); off.forEach(d => critCount.set(d.criterion_id, (critCount.get(d.criterion_id) ?? 0) + Number(d.quantity)));
  const topCrit = [...critCount].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${lowerFirst(core.criteria.find(c => c.id === id)?.name ?? '')} (${n} lượt)`);
  const noViol = s.filter(x => !off.some(d => d.class_id === x.class_id)).map(x => x.class_name);
  const lead = ranked.filter(r => r.rank !== null && r.rank <= 3);
  const avg = ranked.length ? ranked.reduce((a, r) => a + r.total!, 0) / ranked.length : null;
  const weak = ranked.length >= 4 ? ranked.filter(r => r.total! < (avg ?? 0) - 5).slice(-3) : [];

  let compare = 'Chưa có số liệu tuần trước để so sánh.';
  const improved: string[] = [];
  if (prev && prevWeek) {
    const ps = computePeriodScores({ classes: core.classes, ...prev, from: prevWeek.start_date, to: prevWeek.end_date, base }).filter(x => x.total !== null);
    if (ps.length && avg !== null) {
      const pavg = ps.reduce((a, r) => a + r.total!, 0) / ps.length;
      const pOff = prev.discipline.filter(d => (OFFICIAL_STATUSES as readonly string[]).includes(d.status) && d.total_deduction > 0).length;
      compare = `So với tuần ${prevWeek.week_number}: điểm trung bình toàn trường ${avg >= pavg ? 'tăng' : 'giảm'} ${fmt(Math.abs(avg - pavg))} điểm (${fmt(pavg)} → ${fmt(avg)}); số lỗi đã xác nhận ${off.length === pOff ? `giữ nguyên ${pOff}` : `${off.length > pOff ? 'tăng' : 'giảm'} từ ${pOff} ${off.length > pOff ? 'lên' : 'xuống còn'} ${off.length}`}.`;
      ranked.forEach(r => { const p = ps.find(x => x.class_id === r.class_id); if (p && r.total! - p.total! >= 5) improved.push(`${r.class_name} (+${fmt(r.total! - p.total!)})`); });
    }
  }
  const nameList = (a: { class_name: string; total: number | null }[]) => a.map(x => `${x.class_name} (${fmt(x.total)} điểm)`).join(', ');
  const weekPlans = plans.filter(p => p.start_date <= w.end_date && (!p.end_date || p.end_date >= w.start_date));
  const nextPlans = plans.filter(p => p.start_date > w.end_date || (p.end_date && p.end_date > w.end_date));

  return {
    uu_diem: [
      lead.length ? `Các lớp dẫn đầu tuần: ${nameList(lead)}.` : '',
      noViol.length ? `${noViol.length} lớp không có vi phạm nề nếp được xác nhận: ${noViol.join(', ')}.` : '',
      tdth !== null && tdth >= 85 ? `Chất lượng giờ học tốt, điểm sổ TDTH trung bình toàn trường đạt ${fmt(tdth)}.` : '',
      improved.length ? `Có tiến bộ rõ so với tuần trước: ${improved.join(', ')}.` : '',
    ].filter(Boolean).join('\n') || 'Chưa đủ số liệu xác nhận để nêu ưu điểm.',
    khuyet_diem: [
      topCrit.length ? `Lỗi xảy ra nhiều nhất: ${topCrit.join('; ')}.` : 'Không có lỗi nề nếp được xác nhận.',
      groupTotals.length ? `Phân bố theo nhóm: ${groupTotals.map(x => `${x.g.name.replace(/^[IVX]+\.\s*/, '')} ${round((x.n / off.length) * 100, 0)}%`).join(', ')}.` : '',
      weak.length ? `Các lớp cần cố gắng nhiều hơn: ${nameList(weak)}.` : '',
      missing ? `Còn ${missing} tiết học chưa được giáo viên chấm điểm trong tuần (không tính vào điểm TDTH).` : '',
      disputed ? `${disputed} ghi nhận đang giải trình, chưa tính vào điểm chính thức.` : '',
    ].filter(Boolean).join('\n'),
    ket_qua: [
      `Tổng số lớp tham gia: ${s.length}; số lớp đủ điều kiện xếp hạng: ${ranked.length}.`,
      `Tổng số ghi nhận vi phạm hợp lệ: ${off.length}; tổng điểm trừ: ${fmt(off.reduce((a, d) => a + Number(d.total_deduction), 0))}.`,
      `Điểm sổ TDTH toàn trường: ${fmt(tdth)} (${graded.length} tiết đã chấm).`,
      avg !== null ? `Điểm tuần trung bình: ${fmt(avg)}; cao nhất ${fmt(ranked[0]?.total)} (${ranked[0]?.class_name}).` : '',
      compare,
    ].filter(Boolean).join('\n'),
    de_xuat: [
      topCrit.length ? `Chi đội trưởng các lớp nhắc nhở đội viên khắc phục các lỗi: ${topCrit.map(t => t.replace(/ \(.*\)/, '')).join(', ')}.` : '',
      weak.length ? `GVCN các lớp ${weak.map(x => x.class_name).join(', ')} phối hợp Ban chỉ huy chi đội rà soát nề nếp, vệ sinh.` : '',
      missing ? 'Đề nghị giáo viên bộ môn hoàn thành chấm sổ TDTH ngay sau mỗi tiết dạy.' : '',
      'Đội cờ đỏ tiếp tục kiểm tra đúng lịch trực, ghi nhận khách quan, có minh chứng với lỗi theo quy định.',
    ].filter(Boolean).join('\n'),
    nhiem_vu: nextPlans.length || weekPlans.length
      ? [...new Set([...nextPlans, ...weekPlans.filter(p => p.progress < 100)])].slice(0, 5).map(p => `${p.title}${p.start_date ? ` (từ ${viDate(p.start_date)})` : ''}${p.owner_name ? ` – phụ trách: ${p.owner_name}` : ''}.`).join('\n')
      : 'Duy trì nề nếp, vệ sinh lớp học; thực hiện kế hoạch của Liên đội.',
  };
}

export function weeklyReportDoc(core: Core, w: Week, c: WeeklyReportContent, scores: ClassScore[], approved: boolean): DocModel {
  const rows = sortByRank(scores);
  return {
    title: 'Nhận xét thi đua tuần', subtitle: `${weekLabel(w)} – năm học ${core.year?.name ?? ''}${approved ? '' : ' (DỰ THẢO)'}`,
    signers: ['LIÊN ĐỘI TRƯỞNG', 'TỔNG PHỤ TRÁCH ĐỘI'],
    sections: [
      { heading: '1. Ưu điểm', bullets: c.uu_diem.split('\n').filter(Boolean) },
      { heading: '2. Khuyết điểm', bullets: c.khuyet_diem.split('\n').filter(Boolean) },
      { heading: '3. Kết quả', bullets: c.ket_qua.split('\n').filter(Boolean) },
      { heading: 'Bảng xếp hạng tuần', sheetName: 'Xep hang', table: {
        columns: [{ header: 'Hạng', width: 7, align: 'center' }, { header: 'Lớp', width: 8, align: 'center' }, { header: 'Điểm nề nếp', width: 11, numeric: true }, { header: `TDTH × ${getTdthFactor()}`, width: 11, numeric: true }, { header: 'Tổng điểm', width: 11, numeric: true }],
        rows: rows.map(s => [s.rank ?? '—', s.class_name, s.nenep_score, s.tdth_score, s.total]),
      } },
      { heading: '4. Đề xuất khắc phục', bullets: c.de_xuat.split('\n').filter(Boolean) },
      { heading: '5. Nhiệm vụ tuần tới', bullets: c.nhiem_vu.split('\n').filter(Boolean) },
    ],
  };
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
