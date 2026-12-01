import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { deleteCoordinator, listCoordinators, updateCoordinator } from '../api/coordinators';
import { downloadCoordinatorDetails, downloadExport } from '../api/attendance';
import type { Coordinator } from '../types';
import { CoordinatorFormModal } from '../components/CoordinatorFormModal';
import { Download, Pencil, Trash2, UserX, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EmptyRow, Notice, PageHeader, Pager, SkeletonRows, StatusPill, TableFooter } from '../components/ui';

const PAGE_SIZE = 25;

export function CoordinatorsPage() {
  const { canManage } = useAuth();
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Coordinator | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportingDetails, setExportingDetails] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listCoordinators({ page, page_size: PAGE_SIZE, search: search || undefined });
      setCoordinators(data.coordinators);
      setTotal(data.total);
    } catch {
      setError('Could not load coordinators.');
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  async function toggleActive(c: Coordinator) {
    setError(null);
    try {
      await updateCoordinator(c.pc_id, { is_active: !c.is_active });
      await load();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(
        typeof detail === 'string'
          ? detail
          : `Could not ${c.is_active ? 'deactivate' : 'reactivate'} coordinator. Please try again.`
      );
    }
  }

  async function removeCoordinator(coordinator: Coordinator) {
    if (!window.confirm(`Delete ${coordinator.role === 'TRAINEE' ? 'trainee' : 'coordinator'} ${coordinator.name} (${coordinator.pc_id})? Reassign all participants linked to this coordinator first. Historical attendance entries do not block deletion.`)) {
      return;
    }

    setDeletingId(coordinator.pc_id);
    setError(null);
    try {
      await deleteCoordinator(coordinator.pc_id);
      await load();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Could not delete coordinator. Please try again.');
    } finally {
      setDeletingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const now = new Date();

  async function exportCoordinatorAttendance(coordinator: Coordinator) {
    setExportingId(coordinator.pc_id);
    setError(null);
    try {
      await downloadExport({
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        pc_id: coordinator.pc_id,
        include_coordinator_attendance: true,
      });
    } catch {
      setError(`Could not export attendance for ${coordinator.name}. Please try again.`);
    } finally {
      setExportingId(null);
    }
  }

  async function exportCoordinatorDetails() {
    setExportingDetails(true);
    setError(null);
    try {
      await downloadCoordinatorDetails(search || undefined);
    } catch {
      setError('Could not export project coordinator details. Please try again.');
    } finally {
      setExportingDetails(false);
    }
  }

  const colCount = canManage ? 7 : 6;
  return (
    <div>
      <PageHeader
        title="Project Co-Ordinators"
        description="Project Co-ordinators manage field teams. Trainees are standalone and have no reporting relationship. Attendance is managed in Coordinator Attendance."
        actions={canManage && (
          <>
            <button onClick={() => void exportCoordinatorDetails()} disabled={exportingDetails} className="btn btn-secondary">
              {exportingDetails ? 'Exporting…' : 'Export project coordinator details'}
            </button>
            <button onClick={() => setEditing('new')} className="btn btn-primary">Add co-ordinator / trainee</button>
          </>
        )}
      />

      <div className="mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone…" aria-label="Search name or phone" className="field w-72" />
      </div>

      {canManage && editing && (
        <CoordinatorFormModal
          coordinator={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {error && <Notice tone="warn">{error}</Notice>}

      <div className="card overflow-hidden">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {['S.No', 'ID', 'Name', 'Type', 'Phone', 'Status', ...(canManage ? ['Action'] : [])].map((h) => (
                  <th key={h} className={h === 'Action' ? 'text-right' : ''}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && coordinators.length === 0 && <SkeletonRows cols={colCount} />}
              {coordinators.map((c, index) => (
                <tr key={c.pc_id}>
                  <td style={{ color: 'var(--color-ink-faint)' }}>{(page - 1) * PAGE_SIZE + index + 1}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{c.pc_id}</td>
                  <td className="font-bold" style={{ color: 'var(--color-ink)' }}>{c.name}</td>
                  <td>{c.role === 'TRAINEE' ? <StatusPill tone="ok">Trainee</StatusPill> : <StatusPill tone="mute">Project Co-ordinator</StatusPill>}</td>
                  <td style={{ color: 'var(--color-ink-muted)' }}>{c.phone_number ?? '—'}</td>
                  <td>{c.is_active ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="mute">{`Inactive since ${c.deactivated_at ?? '—'}`}</StatusPill>}</td>
                  {canManage && <td className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        onClick={() => void exportCoordinatorAttendance(c)}
                        disabled={exportingId === c.pc_id}
                        className="icon-btn"
                        title="Export attendance"
                        aria-label={`Export attendance for ${c.name}`}
                      >
                        <Download size={16} />
                      </button>
                      <button onClick={() => setEditing(c)} className="icon-btn" title="Edit profile" aria-label={`Edit ${c.name}`}>
                        <Pencil size={16} />
                      </button>
                      <button
                        onClick={() => toggleActive(c)}
                        className="icon-btn"
                        title={c.is_active ? 'Deactivate' : 'Reactivate'}
                        aria-label={`${c.is_active ? 'Deactivate' : 'Reactivate'} ${c.role === 'TRAINEE' ? 'trainee' : 'coordinator'} ${c.name}`}
                      >
                        {c.is_active ? <UserX size={16} /> : <UserCheck size={16} />}
                      </button>
                      <button
                        onClick={() => removeCoordinator(c)}
                        disabled={deletingId === c.pc_id}
                        className="icon-btn hover:!bg-[var(--color-absent-bg)] hover:!text-[var(--color-absent)]"
                        title="Delete person"
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>}
                </tr>
              ))}
              {!loading && coordinators.length === 0 && (
                <EmptyRow cols={colCount}>No coordinators match these filters.</EmptyRow>
              )}
            </tbody>
          </table>
        </div>
        <TableFooter>
          <span>Total co-ordinators and trainees: <b style={{ color: 'var(--color-ink)' }}>{total.toLocaleString('en-IN')}</b></span>
          {totalPages > 1 && <Pager page={page} pages={totalPages} onPage={setPage} />}
        </TableFooter>
      </div>
    </div>
  );
}
