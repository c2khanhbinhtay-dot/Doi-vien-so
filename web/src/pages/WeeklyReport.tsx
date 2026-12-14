import { useEffect, useState } from 'react';
import { FileText, Wand2, CheckCircle2, Save } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { computePeriodScores } from '../lib/scoring';
import { loadPeriod } from '../lib/service';
import { draftWeeklyReport, weeklyReportDoc } from '../lib/reports';
import { Btn, Card, Empty, ExportButtons, PageHead, Spinner, StatusBadge } from '../components/ui';
import { WeekPicker } from '../components/WeekPicker';
import { nowIso } from '../lib/db';
import { viDateTime } from '../lib/dates';
import type { Plan, Week, WeeklyReport, WeeklyReportContent } from '../types';

const FIELDS: [keyof WeeklyReportContent, string][] = [['uu_diem', '1. Ưu điểm'], ['khuyet_diem', '2. Khuyết điểm'], ['ket_qua', '3. Kết quả'], ['de_xuat', '4. Đề xuất khắc phục'], ['nhiem_vu', '5. Nhiệm vụ tuần tới']];

export default function WeeklyReportPage() {
  const { db, core, currentWeek, base, has, session, toast, userName } = useApp();
  const [week, setWeek] = useState<Week | null>(currentWeek);
  const canEdit = has('admin', 'ldt');
  const [content, setContent] = useState<WeeklyReportContent | null>(null);
  const [busy, setBusy] = useState(false);

  const [data, reload] = useLoad(async () => {
    if (!week) return null;
    const [rep] = await db.list<WeeklyReport>('weekly_reports', { eq: { week_id: week.id } });
    const cur = await loadPeriod(db, week.start_date, week.end_date);
    return { rep: rep ?? null, cur };
  }, [week?.id]);
  useEffect(() => { setContent(data?.rep?.content ?? data?.rep?.draft ?? null); }, [data]);

  if (!week) return <Spinner />;
  const rep = data?.rep;
  const visible = canEdit || rep?.status === 'approved';
  const scores = data ? computePeriodScores({ classes: core.classes, ...data.cur, from: week.start_date, to: week.end_date, base }) : [];

  const generate = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const prevWeek = core.weeks.find(w => w.week_number === week.week_number - 1) ?? null;
      const prev = prevWeek ? await loadPeriod(db, prevWeek.start_date, prevWeek.end_date) : null;
      const plans = await db.list<Plan>('plans');
      const draft = draftWeeklyReport(core, week, data.cur, prev, prevWeek, base, plans);
      if (rep) await db.update<WeeklyReport>('weekly_reports', rep.id, { draft, content: draft, status: 'draft', updated_at: nowIso() });
      else await db.insert<WeeklyReport>('weekly_reports', { week_id: week.id, draft, content: draft, status: 'draft', created_by: session!.profile.id, approved_by: null, approved_at: null, updated_at: nowIso() });
      toast('Đã tạo dự thảo từ số liệu đã xác nhận'); reload();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const save = async (approve = false) => {
    if (!rep || !content) return;
    setBusy(true);
    try {
      await db.update<WeeklyReport>('weekly_reports', rep.id, approve
        ? { content, status: 'approved', approved_by: session!.profile.id, approved_at: nowIso(), updated_at: nowIso() }
        : { content, status: rep.status === 'approved' ? 'approved' : 'edited', updated_at: nowIso() });
      toast(approve ? 'Đã phê duyệt và công bố nhận xét tuần' : 'Đã lưu'); reload();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHead title="Nhận xét tuần toàn Liên đội" sub="Dự thảo tạo tự động từ số liệu đã xác nhận • Liên đội trưởng chỉnh sửa • Tổng phụ trách phê duyệt" icon={<FileText className="h-5 w-5" />}
        action={<WeekPicker value={week} onChange={setWeek} />} />
      {!data ? <Spinner /> : !visible ? <Empty>Nhận xét tuần này chưa được phê duyệt công bố.</Empty> : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap items-center gap-2">
              {rep ? <StatusBadge s={rep.status === 'approved' ? 'approved' : 'draft'} label={rep.status === 'approved' ? 'Đã phê duyệt' : rep.status === 'edited' ? 'Đã chỉnh sửa – chờ duyệt' : 'Dự thảo'} /> : <span className="text-sm text-slate-500">Chưa có nhận xét cho tuần này.</span>}
              {rep?.approved_at && <span className="text-xs text-slate-500">Duyệt bởi {userName(rep.approved_by)} lúc {viDateTime(rep.approved_at)}</span>}
              <div className="ml-auto flex flex-wrap gap-2">
                {canEdit && rep?.status !== 'approved' && <Btn kind="gold" busy={busy} onClick={() => (!rep || confirm('Tạo lại dự thảo sẽ ghi đè nội dung đang sửa. Tiếp tục?')) && generate()}><Wand2 className="h-4 w-4" />{rep ? 'Tạo lại dự thảo' : 'Tạo dự thảo'}</Btn>}
                {canEdit && rep && <Btn kind="outline" busy={busy} onClick={() => save(false)}><Save className="h-4 w-4" />Lưu</Btn>}
                {has('admin') && rep && rep.status !== 'approved' && <Btn kind="green" busy={busy} onClick={() => save(true)}><CheckCircle2 className="h-4 w-4" />Phê duyệt</Btn>}
              </div>
            </div>
            {rep && content && <div className="mt-3 border-t pt-3"><ExportButtons fileBase={`Nhan_xet_tuan_${week.week_number}`} build={() => weeklyReportDoc(core, week, content, scores, rep.status === 'approved')} /></div>}
          </Card>
          {content && (
            <div className="space-y-3">
              {FIELDS.map(([k, label]) => (
                <Card key={k} title={label}>
                  {canEdit && rep?.status !== 'approved'
                    ? <textarea className="w-full" rows={Math.max(3, content[k].split('\n').length + 1)} value={content[k]} onChange={e => setContent({ ...content, [k]: e.target.value })} />
                    : <ul className="list-disc space-y-1 pl-5 text-[15px]">{content[k].split('\n').filter(Boolean).map((l, i) => <li key={i}>{l}</li>)}</ul>}
                </Card>
              ))}
              <p className="text-xs text-slate-500">Dự thảo chỉ dùng số liệu đã xác nhận: không nêu tên học sinh; không coi tiết chưa chấm là 0 điểm; vi phạm đang giải trình không tính; chỉ nói "tiến bộ" khi có số liệu tuần trước. Mỗi dòng là một ý khi xuất file.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
