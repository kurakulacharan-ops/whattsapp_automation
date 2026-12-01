import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { getAttendanceGrid, overrideAttendanceCell, saveCoordinatorAttendance } from '../api/attendance';
import { listCoordinators } from '../api/coordinators';
import type { AttendanceGridRow, AttendanceRole, Coordinator } from '../types';
import { CODE_META, codeMeta, tally } from '../utils/attendanceCodes';
import { Kpi, Notice } from './ui';
import { ArrowLeft } from 'lucide-react';

const ROLE_OPTIONS: { label: string; value: AttendanceRole | '' }[] = [
  { label: 'All groups', value: '' },
  { label: 'Project Co-ordinators & Trainees', value: 'PC' },
  { label: 'Field Supervisors (FS)', value: 'FS' },
  { label: 'Local Supervisors (LS)', value: 'LS' },
  { label: 'Local Supervisor Scanning (LSS)', value: 'LSS' },
];
const ATTENDANCE_CODES = ['P', 'L', 'A', 'AL', 'HD', 'WO', 'H', 'F', 'M', 'N/A'];
const COORDINATOR_ATTENDANCE_CODES = ['P', 'A', 'WO', 'H'];
const CODE_LABELS: Record<string, string> = {
  P: 'Present',
  L: 'Late',
  A: 'Absent',
  AL: 'Absent late',
  HD: 'Half day',
  WO: 'Week off',
  H: 'Holiday',
  F: 'Flagged',
  M: 'Manual',
  'N/A': 'Not applicable',
  '—': 'No result',
};

export function MonthlyAttendanceGrid({ onClose, canManage }: { onClose: () => void; canManage: boolean }) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [role, setRole] = useState<AttendanceRole | ''>('');
  const [personStatus, setPersonStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [pcId, setPcId] = useState('');
  const [rows, setRows] = useState<AttendanceGridRow[]>([]);
  const [days, setDays] = useState<string[]>([]);
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ row: AttendanceGridRow; date: string } | null>(null);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [code, setCode] = useState('P');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const requestSequence = useRef(0);

  const fetchGrid = useCallback(() => getAttendanceGrid({
    month,
    year,
    role: role || undefined,
    pc_id: pcId || undefined,
  }), [month, year, role, pcId]);

  useEffect(() => {
    let active = true;
    const requestId = ++requestSequence.current;
    fetchGrid()
      .then((result) => {
        if (active && requestId === requestSequence.current) {
          setError(null);
          setDays(result.days);
          setRows(result.rows);
        }
      })
      .catch((err: unknown) => {
        const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
        if (active && requestId === requestSequence.current) {
          setError(typeof detail === 'string' ? detail : 'Could not load the monthly attendance grid.');
        }
      })
      .finally(() => {
        if (active && requestId === requestSequence.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchGrid]);

  useEffect(() => {
    listCoordinators({ page_size: 1000 })
      .then((result) => setCoordinators(result.coordinators))
      .catch(() => setError('Could not load project co-ordinator filters.'));
  }, []);

  function openCell(row: AttendanceGridRow, date: string) {
    setEditing({ row, date });
    setCode(row.attendance[date] === '—' ? 'P' : row.attendance[date]);
    setReason('');
    setSelectedDates([date]);
  }

  async function saveOverride() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    const datesToSave = [...selectedDates].sort();
    const savedDates: string[] = [];
    try {
      for (const date of datesToSave) {
        if (editing.row.role === 'PC' || editing.row.role === 'TRAINEE') {
          await saveCoordinatorAttendance({
            pc_id: editing.row.employee_id,
            date,
            attendance_code: code as 'P' | 'A' | 'WO' | 'H',
            reason: reason.trim() || undefined,
          });
        } else {
          await overrideAttendanceCell({
            employee_id: editing.row.employee_id,
            date,
            attendance_code: code,
            reason: reason.trim() || undefined,
          });
        }
        savedDates.push(date);
      }
      setRows((current) => current.map((row) => row.employee_id === editing.row.employee_id
        ? { ...row, attendance: { ...row.attendance, ...Object.fromEntries(savedDates.map((date) => [date, code])) } }
        : row));
      setEditing(null);
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      if (savedDates.length) {
        setRows((current) => current.map((row) => row.employee_id === editing.row.employee_id
          ? { ...row, attendance: { ...row.attendance, ...Object.fromEntries(savedDates.map((date) => [date, code])) } }
          : row));
        setSelectedDates(datesToSave.filter((date) => !savedDates.includes(date)));
        setError(`Saved ${savedDates.length} of ${datesToSave.length} selected days. ${typeof detail === 'string' ? detail : 'The remaining days were not saved.'}`);
      } else {
        setError(typeof detail === 'string' ? detail : 'Could not save the attendance change.');
      }
    } finally {
      setSaving(false);
    }
  }

  const parentName = (row: AttendanceGridRow) => {
    if (row.pc_id) {
      return coordinators.find((person) => person.pc_id === row.pc_id)?.name ?? row.pc_id;
    }
    return '—';
  };

  const visibleRows = rows.filter((row) => personStatus === 'all'
    || (personStatus === 'active' ? row.is_active : !row.is_active));
  const rowTallies = visibleRows.map((row) => tally(days.map((d) => row.attendance[d] ?? '—')));
  const overall = tally(visibleRows.flatMap((row) => days.map((d) => row.attendance[d] ?? '—')));
  const isWeekend = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
  const stickyName = { position: 'sticky' as const, left: 0, zIndex: 2, background: 'inherit' };
  const rateColor = (r: number | null) => r === null ? 'var(--color-ink-faint)' : r >= 90 ? 'var(--color-present)' : r >= 75 ? '#a06b00' : 'var(--color-absent)';

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.65rem] font-extrabold leading-tight" style={{ color: 'var(--color-ink)' }}>Monthly Attendance</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--color-ink-muted)' }}>
            Automated results remain unchanged unless an admin saves a reasoned cell override. Holidays, week-offs, and saved overrides still apply.
          </p>
        </div>
        <button onClick={onClose} className="btn btn-secondary">
          <ArrowLeft size={15} /> Back to submissions
        </button>
      </div>

      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <select
          value={month}
          onChange={(event) => { setLoading(true); setError(null); setMonth(Number(event.target.value)); }}
          aria-label="Attendance month"
          className="field"
        >
          {Array.from({ length: 12 }, (_, index) => (
            <option key={index + 1} value={index + 1}>
              {new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date(2025, index, 1))}
            </option>
          ))}
        </select>
        <input
          type="number" min="2000" max="2100" value={year}
          onChange={(event) => { setLoading(true); setError(null); setYear(Number(event.target.value)); }}
          aria-label="Attendance year" className="field w-24"
        />
        <select
          value={role}
          onChange={(event) => { setLoading(true); setError(null); setRole(event.target.value as AttendanceRole | ''); }}
          aria-label="Attendance department" className="field"
        >
          {ROLE_OPTIONS.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}
        </select>
        <select
          value={personStatus}
          onChange={(event) => setPersonStatus(event.target.value as 'all' | 'active' | 'inactive')}
          aria-label="Filter active or inactive participants" className="field"
        >
          <option value="all">Active + inactive this month</option>
          <option value="active">Active participants</option>
          <option value="inactive">Inactive this month</option>
        </select>
        <select
          value={pcId}
          onChange={(event) => { setLoading(true); setError(null); setPcId(event.target.value); }}
          aria-label="Filter by project co-ordinator" className="field"
        >
          <option value="">All project co-ordinators</option>
          {coordinators.map((coordinator) => (
            <option key={coordinator.pc_id} value={coordinator.pc_id}>{coordinator.name}</option>
          ))}
        </select>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi loading={loading} label="People" value={visibleRows.length.toLocaleString('en-IN')} accent="var(--color-accent)" />
        <Kpi loading={loading} label="Attendance rate" value={overall.rate === null ? '—' : `${Math.round(overall.rate)}%`} accent={rateColor(overall.rate)} hint="Present ÷ working days" />
        <Kpi loading={loading} label="Present person-days" value={overall.present.toLocaleString('en-IN')} accent="var(--color-present)" hint={`P + L + M across ${visibleRows.length} people`} />
        <Kpi loading={loading} label="Absent person-days" value={overall.absent.toLocaleString('en-IN')} accent="var(--color-absent)" hint="A + AL across the selected month" />
      </div>

      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Legend">
        {ATTENDANCE_CODES.map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--color-ink-muted)' }}>
            <span className="code-chip !min-w-0 !px-1.5 !py-0 !text-[10px]" style={{ background: CODE_META[c]?.bg, color: CODE_META[c]?.fg }}>{c}</span>
            {CODE_LABELS[c]}
          </span>
        ))}
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      <div className="card overflow-hidden">
        <div className="table-wrap" style={{ maxHeight: '68vh' }}>
          <table className="data-table" style={{ width: 'max-content', minWidth: '100%' }}>
            <thead>
              <tr>
                {['S.No', 'ID', 'Name', 'Group', 'Reports to'].map((header, i) => (
                  <th key={header} style={i === 2 ? { position: 'sticky', left: 0, zIndex: 3 } : undefined}>{header}</th>
                ))}
                {days.map((header) => (
                  <th key={header} className="!px-1 text-center" style={isWeekend(header) ? { color: 'var(--color-accent)' } : undefined} title={header}>
                    {header.length === 10 && header.startsWith('202') ? header.slice(-2) : header}
                  </th>
                ))}
                {['Present', 'Absent', 'Rate'].map((h) => <th key={h} className="text-right">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, index) => {
                const t = rowTallies[index];
                return (
                  <tr key={row.employee_id} style={{ background: '#fff' }}>
                    <td style={{ color: 'var(--color-ink-faint)' }}>{index + 1}</td>
                    <td className="whitespace-nowrap" style={{ color: 'var(--color-ink-muted)' }}>{row.employee_id}</td>
                    <td className="whitespace-nowrap font-bold" style={{ ...stickyName, color: 'var(--color-ink)', boxShadow: '1px 0 0 var(--color-border-subtle)' }}>{row.name}</td>
                    <td className="whitespace-nowrap" style={{ color: 'var(--color-ink-muted)' }}>{row.role}</td>
                    <td className="whitespace-nowrap" style={{ color: 'var(--color-ink-muted)' }}>{parentName(row)}</td>
                    {days.map((date) => {
                      const marker = row.attendance[date] ?? '—';
                      const meta = codeMeta(marker);
                      const cellStyle = { color: meta.fg, background: meta.bg };
                      return (
                        <td key={date} className="!px-0.5 !py-1 text-center">
                          {canManage ? <button
                            type="button"
                            onClick={() => openCell(row, date)}
                            title={`${date}: ${CODE_LABELS[marker] ?? marker}. Click to edit.`}
                            aria-label={`${row.name} ${date} attendance ${marker}; edit`}
                            className="min-w-9 rounded-md px-1 py-1 text-[11px] font-extrabold transition-transform hover:scale-110 hover:shadow-md focus-visible:scale-110"
                            style={cellStyle}
                          >
                            {marker}
                          </button> : <span
                            title={`${date}: ${CODE_LABELS[marker] ?? marker}`}
                            className="inline-block min-w-9 rounded-md px-1 py-1 text-[11px] font-extrabold"
                            style={cellStyle}
                          >{marker}</span>}
                        </td>
                      );
                    })}
                    <td className="text-right font-bold" style={{ color: 'var(--color-present)' }}>{t.present}</td>
                    <td className="text-right font-bold" style={{ color: t.absent ? 'var(--color-absent)' : 'var(--color-ink-faint)' }}>{t.absent}</td>
                    <td className="text-right font-extrabold" style={{ color: rateColor(t.rate) }}>{t.rate === null ? '—' : `${Math.round(t.rate)}%`}</td>
                  </tr>
                );
              })}
              {!loading && visibleRows.length === 0 && (
                <tr><td colSpan={8 + days.length} className="!py-14 text-center" style={{ color: 'var(--color-ink-faint)' }}>No attendance participants found for this status and month.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <p className="p-4 text-sm" style={{ color: 'var(--color-ink-muted)' }}>Loading monthly attendance…</p>}
      </div>
      <p className="mt-2 text-xs" style={{ color: 'var(--color-ink-muted)' }}>
        Attendance participants in this view: {visibleRows.length}
      </p>

      {canManage && editing && (
        createPortal(<div className="modal-backdrop overflow-y-auto" role="dialog" aria-modal="true" aria-label="Edit attendance" style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', overflowY: 'auto', padding: '1rem', background: 'rgba(12, 31, 63, 0.68)', backdropFilter: 'blur(2px)' }}>
          <div className="modal w-full max-w-2xl p-6" style={{ position: 'relative', display: 'block', flex: '0 0 auto', width: 'min(42rem, calc(100vw - 2rem))', minHeight: 'min(22rem, calc(100vh - 2rem))', maxHeight: 'calc(100vh - 2rem)', overflowY: 'auto', boxSizing: 'border-box', margin: 'auto', transform: 'none', animation: 'none', background: '#fff', color: '#12203a', border: '2px solid #d9e2f0', borderRadius: '1rem', opacity: 1, boxShadow: '0 24px 60px -12px rgba(12, 31, 63, 0.55)' }}>
            <h2 className="mb-1 text-lg font-extrabold" style={{ color: 'var(--color-ink)' }}>Edit attendance</h2>
            <p className="mb-5 text-sm" style={{ color: 'var(--color-ink-muted)' }}>
              {editing.row.name} · {editing.row.employee_id} · {editing.date}
            </p>
            {error && <Notice tone="error">{error}</Notice>}
            <fieldset className="mb-4">
              <legend className="field-label">Apply to dates in this month ({selectedDates.length} selected)</legend>
              <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-10">
                {days.map((date) => {
                  const selected = selectedDates.includes(date);
                  const marker = editing.row.attendance[date] ?? '—';
                  return <label key={date} title={`${date}: ${CODE_LABELS[marker] ?? marker}`} className="flex cursor-pointer items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-xs font-semibold" style={{ borderColor: selected ? 'var(--color-accent)' : 'var(--color-border)', background: selected ? 'var(--color-accent-bg)' : '#fff', color: 'var(--color-ink)' }}>
                    <input type="checkbox" checked={selected} onChange={(event) => setSelectedDates((current) => event.target.checked ? [...current, date].sort() : current.filter((value) => value !== date))} />
                    {date.slice(-2)}
                  </label>;
                })}
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--color-ink-faint)' }}>Choose one or more dates. Each selected date will be saved as an audited override.</p>
            </fieldset>
            <label className="field-label">Attendance code</label>
            <select value={code} onChange={(event) => setCode(event.target.value)} className="field mb-4 w-full">
              {(editing.row.role === 'PC' || editing.row.role === 'TRAINEE' ? COORDINATOR_ATTENDANCE_CODES : ATTENDANCE_CODES).map((value) => <option key={value} value={value}>{value} — {CODE_LABELS[value]}</option>)}
            </select>
            <label className="field-label">Reason for change (optional)</label>
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} className="field w-full resize-y" />
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="btn btn-ghost">Cancel</button>
              <button onClick={() => void saveOverride()} disabled={saving || selectedDates.length === 0} className="btn btn-primary">
                {saving ? 'Saving…' : selectedDates.length > 1 ? `Save ${selectedDates.length} overrides` : 'Save override'}
              </button>
            </div>
          </div>
        </div>, document.body)
      )}
    </section>
  );
}
