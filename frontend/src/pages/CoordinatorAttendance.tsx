import { useCallback, useEffect, useState } from 'react';
import { initializeCoordinatorAttendanceDefaults, listCoordinatorAttendance, saveCoordinatorAttendance } from '../api/attendance';
import { listCoordinators } from '../api/coordinators';
import type { AttendanceRecord, Coordinator } from '../types';
import { EmptyRow, Notice, PageHeader, Pager, SkeletonRows, TableFooter } from '../components/ui';

const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts;
};

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'range';
type CoordinatorRoleFilter = '' | 'PC' | 'TRAINEE';
type CoordinatorAttendanceRow = {
  coordinator: Coordinator;
  attendanceDate: string;
  saved?: AttendanceRecord;
};

function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function isRangeRequest(from: string, to: string) {
  return Boolean(from || to);
}

function rangeForPreset(preset: Exclude<DatePreset, 'range'>, currentDate: string): [string, string] {
  if (preset === 'today') return [currentDate, currentDate];
  if (preset === 'yesterday') {
    const yesterday = shiftDate(currentDate, -1);
    return [yesterday, yesterday];
  }
  if (preset === 'week') {
    const weekday = new Date(`${currentDate}T00:00:00Z`).getUTCDay();
    return [shiftDate(currentDate, -((weekday + 6) % 7)), currentDate];
  }
  return [`${currentDate.slice(0, 7)}-01`, currentDate];
}

export function CoordinatorAttendancePage() {
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [pcId, setPcId] = useState('');
  const [roleFilter, setRoleFilter] = useState<CoordinatorRoleFilter>('');
  const [date, setDate] = useState(today);
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [statuses, setStatuses] = useState<Record<string, 'P' | 'A' | 'WO' | 'H'>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savedByCoordinator, setSavedByCoordinator] = useState<Record<string, AttendanceRecord>>({});
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  function selectDatePreset(preset: DatePreset) {
    setDatePreset(preset);
    if (preset === 'range') {
      setDateFrom((current) => current || date);
      setDateTo((current) => current || date);
      return;
    }
    const [from, to] = rangeForPreset(preset, today());
    if (preset === 'today' || preset === 'yesterday') {
      setDate(from);
      setDateFrom('');
      setDateTo('');
    } else {
      setDate(to);
      setDateFrom(from);
      setDateTo(to);
    }
  }

  useEffect(() => {
    listCoordinators({ page_size: 1000, is_active: true, role: roleFilter || undefined })
      .then((result) => { setCoordinators(result.coordinators); })
      .catch(() => setError('Could not load project coordinators.'));
  }, [roleFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (!dateFrom && !dateTo && date === today()) {
        await initializeCoordinatorAttendanceDefaults(date);
      }
      const result = await listCoordinatorAttendance({
        date_from: dateFrom || date, date_to: dateTo || date, pc_id: pcId || undefined,
        attendance_status: (filterStatus || undefined) as 'present' | 'absent' | 'week_off' | 'holiday' | undefined,
        search: search || undefined, page: isRangeRequest(dateFrom, dateTo) ? 1 : page,
        page_size: isRangeRequest(dateFrom, dateTo) ? 500 : pageSize,
      });
      setRecords(result.records);
      setTotal(result.total);
      setSavedByCoordinator(Object.fromEntries(
        [...result.records].reverse().map((record) => [record.employee_id, record])
      ));
    } catch {
      setError('Could not load coordinator attendance.');
    } finally {
      setLoading(false);
    }
  }, [date, dateFrom, dateTo, pcId, filterStatus, search, page, pageSize, coordinators]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [date, dateFrom, dateTo, pcId, filterStatus, search, pageSize]);
  useEffect(() => { setStatuses({}); setReasons({}); }, [date, dateFrom, dateTo]);

  async function save(coordinator: Coordinator, attendanceDate: string, saved?: AttendanceRecord) {
    const key = `${coordinator.pc_id}:${attendanceDate}`;
    const code = statuses[key] ?? saved?.attendance_code as 'P' | 'A' | 'WO' | 'H' | undefined;
    if (!code) return;
    setSaving(key);
    setError('');
    setNotice('');
    try {
      const savedRecord = await saveCoordinatorAttendance({
        pc_id: coordinator.pc_id, date: attendanceDate, attendance_code: code,
        reason: reasons[key]?.trim() || undefined,
      });
      setStatuses((current) => ({ ...current, [key]: code }));
      setSavedByCoordinator((current) => ({ ...current, [coordinator.pc_id]: savedRecord }));
      setNotice(`Attendance saved for ${coordinator.name}.`);
      if (filterStatus && savedRecord.attendance_status !== filterStatus) {
        await load();
      } else {
        setRecords((current) => {
          const exists = current.some((record) => record.employee_id === savedRecord.employee_id && record.attendance_date === savedRecord.attendance_date);
          return exists ? current.map((record) => record.employee_id === savedRecord.employee_id && record.attendance_date === savedRecord.attendance_date ? savedRecord : record) : [...current, savedRecord];
        });
        if (!savedByCoordinator[coordinator.pc_id]) setTotal((current) => current + 1);
      }
    } catch {
      setError(`Could not save attendance for ${coordinator.name}.`);
    } finally {
      setSaving(null);
    }
  }

  const currentPageCoordinators = coordinators.filter((item) =>
    (!roleFilter || item.role === roleFilter)
    && (!pcId || item.pc_id === pcId)
    && (!search.trim() || `${item.name} ${item.pc_id}`.toLowerCase().includes(search.trim().toLowerCase()))
  );
  const matchingCoordinatorIds = [...new Set(records.map((record) => record.employee_id))];
  const isDateRange = Boolean(dateFrom || dateTo);
  const pages = Math.max(1, Math.ceil(
    (isDateRange ? total : filterStatus ? matchingCoordinatorIds.length : currentPageCoordinators.length) / pageSize
  ));
  const visibleRows: CoordinatorAttendanceRow[] = isDateRange
    ? (() => {
      const from = dateFrom || date;
      const to = dateTo || date;
      const rangeDates: string[] = [];
      for (let current = from; current <= to && rangeDates.length < 400; current = shiftDate(current, 1)) rangeDates.push(current);
      const rangePeople = currentPageCoordinators;
      return rangeDates.flatMap((day) => rangePeople.map((coordinator) => ({
        coordinator,
        saved: records.find((record) => record.employee_id === coordinator.pc_id && record.attendance_date === day),
        attendanceDate: day,
      })));
    })()
    : (filterStatus
      ? matchingCoordinatorIds.map((id) => coordinators.find((item) => item.pc_id === id)).filter((item): item is Coordinator => !!item)
      : currentPageCoordinators.slice((page - 1) * pageSize, page * pageSize)
    ).map((coordinator) => ({
      coordinator,
      saved: savedByCoordinator[coordinator.pc_id],
      attendanceDate: date,
    }));

  return <section>
    <PageHeader
      title="Project Co-ordinator and Trainee Attendance"
      description="Project Co-ordinators and standalone trainees default to Present on working days and follow the holiday/week-off calendar on closed days. Admin and manual team can edit attendance. This does not use photos, check-ins, or shift times."
    />
    <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
      <select aria-label="Attendance date range preset" value={datePreset} onChange={(event) => selectDatePreset(event.target.value as DatePreset)} className="field">
        <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option><option value="month">This month</option><option value="range">Custom range</option>
      </select>
      {datePreset === 'today' || datePreset === 'yesterday' ? (
        <input aria-label="Date" type="date" value={date} onChange={(event) => { setDatePreset('range'); setDateFrom(event.target.value); setDateTo(event.target.value); setDate(event.target.value); }} className="field" />
      ) : (
        <>
          <input aria-label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="field" />
          <span className="text-sm" style={{ color: 'var(--color-ink-faint)' }}>to</span>
          <input aria-label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="field" />
        </>
      )}
      <select aria-label="Coordinator" value={pcId} onChange={(event) => setPcId(event.target.value)} className="field"><option value="">All co-ordinators and trainees</option>{coordinators.map((item) => <option key={item.pc_id} value={item.pc_id}>{item.role === 'TRAINEE' ? `${item.name} (Trainee)` : item.name}</option>)}</select>
      <select aria-label="Filter PC role" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value as CoordinatorRoleFilter); setPcId(''); }} className="field"><option value="">All roles</option><option value="PC">Project Co-ordinator (PC)</option><option value="TRAINEE">Trainee</option></select>
      <select aria-label="Status" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)} className="field"><option value="">All statuses</option><option value="present">Present</option><option value="absent">Absent</option><option value="week_off">Week-off</option><option value="holiday">Holiday</option></select>
      <input aria-label="Search coordinator" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search coordinator…" className="field ml-auto w-56" />
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    {notice && <Notice tone="ok">{notice}</Notice>}
    <div className="card overflow-hidden">
      <div className="table-wrap"><table className="data-table">
        <thead><tr>{['ID', 'Project Co-ordinator / Trainee', 'Attendance date', 'Attendance', 'Reason / note', 'Action'].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
        <tbody>
          {loading && visibleRows.length === 0 && <SkeletonRows cols={6} />}
          {visibleRows.map(({ coordinator, saved, attendanceDate }) => {
            const rowKey = `${coordinator.pc_id}:${attendanceDate}`;
            const value = statuses[rowKey] ?? (saved?.attendance_code as 'P' | 'A' | 'WO' | 'H' | undefined) ?? '';
            const reason = reasons[rowKey] ?? saved?.reason ?? '';
            return <tr key={rowKey}>
              <td style={{ color: 'var(--color-ink-muted)' }}>{coordinator.pc_id}</td>
              <td className="font-bold">{coordinator.role === 'TRAINEE' ? `${coordinator.name} (Trainee)` : coordinator.name}</td>
              <td style={{ color: 'var(--color-ink-muted)' }}>{saved?.attendance_date ?? attendanceDate}</td>
              <td>
                <select
                  aria-label={`Attendance for ${coordinator.name} on ${attendanceDate}`}
                  value={value}
                  onChange={(event) => setStatuses((current) => ({ ...current, [rowKey]: event.target.value as 'P' | 'A' | 'WO' | 'H' }))}
                  className="field font-bold"
                  style={value === 'P' ? { background: '#c6efce', color: '#1f6b24', borderColor: '#a8dfb2' } : value === 'A' ? { background: '#ffc7ce', color: '#a61e2b', borderColor: '#f5a3ad' } : value === 'WO' ? { background: '#dcdfe4', color: '#4b5563', borderColor: '#c3c8d0' } : value === 'H' ? { background: '#d9ead3', color: '#3d6b2f', borderColor: '#bcd8b1' } : undefined}
                >
                  <option value="">Select status</option><option value="P">Present</option><option value="A">Absent</option><option value="WO">Week-off</option><option value="H">Holiday</option>
                </select>
              </td>
              <td><details>
                <summary className="cursor-pointer select-none text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
                  {reason.trim() ? 'View / edit note' : 'Add note'}
                </summary>
                <input value={reason} onChange={(event) => setReasons((current) => ({ ...current, [rowKey]: event.target.value }))} placeholder="Optional" aria-label={`Reason for ${coordinator.name} on ${attendanceDate}`} className="field mt-2 w-full" />
              </details></td>
              <td><button disabled={!value || saving === rowKey} onClick={() => void save(coordinator, attendanceDate, saved)} className="btn btn-primary btn-sm">{saving === rowKey ? 'Saving…' : saved ? 'Update' : 'Save'}</button></td>
            </tr>;
          })}
          {!loading && visibleRows.length === 0 && <EmptyRow cols={6}>No project co-ordinator or trainee records for this date/filter.</EmptyRow>}
        </tbody>
      </table></div>
      <TableFooter>
        <span>
          Show <select aria-label="Rows per page" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))} className="field mx-1.5 !min-h-0 !py-0.5">{[5, 10, 20, 25, 50, 100].map((size) => <option key={size}>{size}</option>)}</select> per page
        </span>
        {pages > 1 && <Pager page={page} pages={pages} onPage={setPage} />}
      </TableFooter>
    </div>
  </section>;
}
