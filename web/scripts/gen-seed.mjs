// Sinh SQL seed tiêu chí từ src/data/criteria.ts (nguồn duy nhất)
import { CRITERIA, CRITERIA_GROUPS } from '../src/data/criteria.ts';
const q = v => v === undefined || v === null ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
let out = '-- ===== DANH MỤC TIÊU CHÍ (Quy chế thi đua nề nếp 2025–2026 & Quy định sổ TDTH) =====\n';
out += 'INSERT INTO criteria_groups (code, name, sort_order) VALUES\n' + CRITERIA_GROUPS.map(g => `  (${q(g.code)}, ${q(g.name)}, ${g.order})`).join(',\n') + '\nON CONFLICT (code) DO NOTHING;\n\n';
out += 'INSERT INTO criteria (group_id, code, name, calculation_type, deduction_rate, min_deduction, max_deduction, unit, max_per_session, requires_evidence, effective_from, note, source, gvbm_can_record)\nSELECT g.id, v.code, v.name, v.calc, v.rate, v.mn, v.mx, v.unit, v.cap, v.ev, DATE \'2025-08-21\', v.note, v.src, v.gv\nFROM (VALUES\n';
out += CRITERIA.map(c => `  (${q(c.group)}, ${q(c.code)}, ${q(c.name)}, ${q(c.calc)}, ${c.rate}::numeric, ${q(c.min)}::numeric, ${q(c.max)}::numeric, ${q(c.unit)}, ${q(c.cap)}::numeric, ${!!c.evidence}, ${q(c.note)}, ${q(c.source)}, ${!!c.gvbm})`).join(',\n');
out += '\n) AS v(grp, code, name, calc, rate, mn, mx, unit, cap, ev, note, src, gv)\nJOIN criteria_groups g ON g.code = v.grp\nON CONFLICT (code) DO NOTHING;\n';
process.stdout.write(out);
