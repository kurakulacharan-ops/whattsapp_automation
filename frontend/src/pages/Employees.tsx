import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { deleteEmployee, listEmployees, updateEmployee } from '../api/employees';
import { listCoordinators, moveTraineeToCoordinator } from '../api/coordinators';
import { downloadExport, downloadParticipantDetails } from '../api/attendance';
import type { Coordinator, Employee } from '../types';
import { EmployeeFormModal } from '../components/EmployeeFormModal';
import { EnrollFaceModal } from '../components/EnrollFaceModal';
import { Download, ScanFace, Pencil, Trash2, UserX, UserCheck, MoveRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EmptyRow, Notice, PageHeader, Pager, SkeletonRows, StatusPill, TableFooter } from '../components/ui';

const PAGE_SIZE = 25;

export function EmployeesPage() {
  const { canManage } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pcFilter, setPcFilter] = useState(
    () => new URLSearchParams(window.location.search).get('pc_id') ?? ''
  );
  const [roleFilter, setRoleFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState(
    () => new URLSearchParams(window.location.search).get('area') ?? ''
  );
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const [editing, setEditing] = useState<Employee | null | 'new'>(null);
  const [enrolling, setEnrolling] = useState<Employee | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (roleFilter === 'PC') {
        const result = await listCoordinators({
          is_active: showInactive ? false : true,
          search: search || undefined,
          page,
          page_size: PAGE_SIZE,
          role: 'PC',
        });
        setCoordinators((current) => {
          const byId = new Map(current.map((item) => [item.pc_id, item]));
          result.coordinators.forEach((item) => byId.set(item.pc_id, item));
          return [...byId.values()];
        });
        setEmployees([]);
        setTotal(result.total);
        return;
      }
      const data = await listEmployees({
        pc_id: pcFilter || undefined,
        area: areaFilter || undefined,
        role: (roleFilter || undefined) as 'FS' | 'LS' | 'LSS' | undefined,
        is_active: showInactive ? false : true,
        search: search || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setEmployees(data.employees);
      setTotal(data.total);
    } catch {
      setError('Could not load attendance participants.');
    } finally {
      setLoading(false);
    }
  }, [pcFilter, areaFilter, roleFilter, showInactive, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [pcFilter, areaFilter, roleFilter, showInactive, search]);

  useEffect(() => {
    Promise.all([
      listCoordinators({ page_size: 500, role: 'PC' }),
      listEmployees({ pc_id: pcFilter || undefined, page_size: 100000 }),
    ])
      .then(([coordinatorResult, participantResult]) => {
        setCoordinators(coordinatorResult.coordinators);
        setAreas([...new Set(
          participantResult.employees
            .map((employee) => employee.area?.trim())
            .filter((area): area is string => Boolean(area))
        )].sort((a, b) => a.localeCompare(b)));
      })
      .catch(() => setError('Could not load coordinator or area filters.'));
  }, [pcFilter]);

  async function moveTrainee(emp: Employee) {
    if (!window.confirm(`Move ${emp.name} (${emp.employee_id}) to Project Co-ordinators as a standalone trainee? Their ID and attendance history will be retained. Future attendance will be managed in Coordinator Attendance.`)) return;
    setError(null);
    try {
      await moveTraineeToCoordinator(emp.employee_id);
      await load();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : `Could not move ${emp.name} to the Project Co-ordinators list.`);
    }
  }

  async function toggleActive(emp: Employee) {
    setError(null);
    try {
      await updateEmployee(emp.employee_id, { is_active: !emp.is_active });
      if (emp.is_active) {
        // Keep the newly inactive participant visible so deactivation is not
        // mistaken for deletion; the row is labelled with its inactive date.
        setShowInactive(true);
      } else {
        await load();
      }
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(
        typeof detail === 'string'
          ? detail
          : `Could not ${emp.is_active ? 'deactivate' : 'reactivate'} participant. Please try again.`
      );
    }
  }

  async function removeEmployee(employee: Employee) {
    if (!window.confirm(`Delete ${employee.name} (${employee.employee_id})? Current attendance records, overrides, and child assignments must be cleared first. Superseded attempt history is retained for audit.`)) {
      return;
    }

    setDeletingId(employee.employee_id);
    setError(null);
    try {
      await deleteEmployee(employee.employee_id);
      await load();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Could not delete participant. Please try again.');
    } finally {
      setDeletingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const now = new Date();

  async function exportEmployeeAttendance(employee: Employee) {
    setExportingId(employee.employee_id);
    setError(null);
    try {
      await downloadExport({
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        employee_id: employee.employee_id,
      });
    } catch {
      setError(`Could not export attendance for ${employee.name}. Please try again.`);
    } finally {
      setExportingId(null);
    }
  }

  async function exportFilteredAttendance() {
    setExportingId('filtered');
    setError(null);
    try {
      await downloadExport({
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        pc_id: pcFilter || undefined,
        area: areaFilter || undefined,
      });
    } catch {
      setError('Could not export attendance for these filters. Please try again.');
    } finally {
      setExportingId(null);
    }
  }

  async function exportFilteredParticipantDetails() {
    setExportingId('details');
    setError(null);
    try {
      await downloadParticipantDetails({
        pc_id: pcFilter || undefined,
        area: areaFilter || undefined,
        is_active: showInactive ? false : true,
        search: search || undefined,
      });
    } catch {
      setError('Could not export participant details for these filters. Please try again.');
    } finally {
      setExportingId(null);
    }
  }

  const colCount = canManage ? 9 : 8;
  const inactiveLabel = (since: string | null) => `Inactive since ${since ?? '—'}`;
  const rolePill = (role: string) => (
    <span className="pill" style={{ background: 'var(--color-accent-bg)', color: 'var(--color-accent)' }}>{role}</span>
  );

  return (
    <div>
      <PageHeader
        title="Attendance Participants"
        description="Each attendance participant reports directly to a project co-ordinator."
        actions={canManage && (
          <>
            <button onClick={() => void exportFilteredAttendance()} disabled={exportingId !== null} className="btn btn-secondary">
              Export filtered attendance
            </button>
            <button onClick={() => void exportFilteredParticipantDetails()} disabled={exportingId !== null} className="btn btn-secondary">
              Export participant details
            </button>
            <button onClick={() => setEditing('new')} className="btn btn-primary">Add participant</button>
          </>
        )}
      />

      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <select
          value={roleFilter}
          onChange={(e) => { setRoleFilter(e.target.value); setPcFilter(''); setAreaFilter(''); }}
          aria-label="Filter by role"
          className="field"
        >
          <option value="">All roles</option>
          <option value="PC">Project Coordinator (PC)</option>
          <option value="FS">Field Supervisor (FS)</option>
          <option value="LS">Local Supervisor (LS)</option>
          <option value="LSS">Local Supervisor Scanning (LSS)</option>
        </select>
        <select value={pcFilter} onChange={(e) => setPcFilter(e.target.value)} aria-label="Filter by coordinator" className="field">
          <option value="">All coordinators</option>
          {coordinators.map((c) => <option key={c.pc_id} value={c.pc_id}>{c.name}</option>)}
        </select>
        <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} aria-label="Filter by participant area" className="field">
          <option value="">All areas</option>
          {areas.map((area) => <option key={area} value={area}>{area}</option>)}
        </select>
        {(pcFilter || areaFilter) && (
          <button
            onClick={() => { setPcFilter(''); setAreaFilter(''); window.history.replaceState(null, '', window.location.pathname); }}
            className="btn btn-ghost btn-sm"
          >
            Clear coordinator/area
          </button>
        )}
        <label className="flex items-center gap-2 px-1 text-[13px] font-semibold" style={{ color: 'var(--color-ink-muted)' }}>
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone…" aria-label="Search name or phone" className="field ml-auto w-56" />
      </div>

      {error && <Notice tone="warn">{error}</Notice>}

      <div className="card overflow-hidden">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {['S.No', 'ID', 'Name', 'Department', 'Reports To', 'Area', 'Designation', 'Status', ...(canManage ? ['Action'] : [])].map((h) => (
                  <th key={h} className={h === 'Action' ? 'text-right' : ''}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && employees.length === 0 && roleFilter !== 'PC' && <SkeletonRows cols={colCount} />}
              {roleFilter === 'PC' ? coordinators
                .filter((c) => (!pcFilter || c.pc_id === pcFilter) && c.is_active === !showInactive && (!search || `${c.name} ${c.pc_id} ${c.phone_number ?? ''}`.toLowerCase().includes(search.toLowerCase())))
                .map((pc, index) => (
                <tr key={pc.pc_id}>
                  <td style={{ color: 'var(--color-ink-faint)' }}>{(page - 1) * PAGE_SIZE + index + 1}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{pc.pc_id}</td>
                  <td className="font-bold">{pc.name}</td>
                  <td>{rolePill('PC')}</td>
                  <td>—</td>
                  <td>—</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>Project Coordinator</td>
                  <td>{pc.is_active ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="mute">{inactiveLabel(pc.deactivated_at)}</StatusPill>}</td>
                  {canManage && <td className="text-right">—</td>}
                </tr>
              )) : employees.map((emp, index) => (
                <tr key={emp.employee_id}>
                  <td style={{ color: 'var(--color-ink-faint)' }}>{(page - 1) * PAGE_SIZE + index + 1}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{emp.employee_id}</td>
                  <td className="font-bold" style={{ color: 'var(--color-ink)' }}>{emp.name}</td>
                  <td>{rolePill(emp.role)}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{coordinators.find((coordinator) => coordinator.pc_id === emp.pc_id)?.name ?? '—'}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{emp.area ?? '—'}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{emp.designation ?? '—'}</td>
                  <td>{emp.is_active ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="mute">{inactiveLabel(emp.deactivated_at)}</StatusPill>}</td>
                  {canManage && <td className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <button onClick={() => void exportEmployeeAttendance(emp)} disabled={exportingId !== null} className="icon-btn" title="Export this participant's monthly attendance" aria-label={`Export attendance for ${emp.name}`}>
                        <Download size={16} />
                      </button>
                      <button onClick={() => setEnrolling(emp)} className="icon-btn" title="Enroll face" aria-label={`Enroll face for ${emp.name}`}>
                        <ScanFace size={16} />
                      </button>
                      {emp.role === 'TRAINEE' && <button onClick={() => void moveTrainee(emp)} className="icon-btn" title="Move to Project Co-ordinators as a standalone trainee" aria-label={`Move ${emp.name} to Project Co-ordinators as a trainee`}>
                        <MoveRight size={16} />
                      </button>}
                      <button onClick={() => setEditing(emp)} className="icon-btn" title="Edit" aria-label={`Edit ${emp.name}`}>
                        <Pencil size={16} />
                      </button>
                      <button
                        onClick={() => toggleActive(emp)}
                        className="icon-btn"
                        title={emp.is_active ? 'Deactivate' : 'Reactivate'}
                        aria-label={`${emp.is_active ? 'Deactivate' : 'Reactivate'} participant ${emp.name}`}
                      >
                        {emp.is_active ? <UserX size={16} /> : <UserCheck size={16} />}
                      </button>
                      <button
                        onClick={() => removeEmployee(emp)}
                        disabled={deletingId === emp.employee_id}
                        className="icon-btn hover:!bg-[var(--color-absent-bg)] hover:!text-[var(--color-absent)]"
                        title="Delete participant"
                        aria-label={`Delete participant ${emp.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>}
                </tr>
              ))}
              {!loading && (roleFilter === 'PC' ? total === 0 : employees.length === 0) && (
                <EmptyRow cols={colCount}>No attendance participants match these filters.</EmptyRow>
              )}
            </tbody>
          </table>
        </div>
        <TableFooter>
          <span>Total attendance participants: <b style={{ color: 'var(--color-ink)' }}>{total.toLocaleString('en-IN')}</b></span>
          {totalPages > 1 && <Pager page={page} pages={totalPages} onPage={setPage} />}
        </TableFooter>
      </div>

      {canManage && editing && (
        <EmployeeFormModal
          employee={editing === 'new' ? null : editing}
          coordinators={coordinators}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {canManage && enrolling && <EnrollFaceModal employee={enrolling} onClose={() => setEnrolling(null)} />}
    </div>
  );
}
