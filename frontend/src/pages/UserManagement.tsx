import { useCallback, useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import { listUsers, registerUser } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import type { AccountRole, UserAccount } from '../types';
import { EmptyRow, Notice, PageHeader, Panel, SkeletonRows, StatusPill } from '../components/ui';

export function UserManagementPage() {
  const { role } = useAuth();
  const [users, setUsers] = useState<UserAccount[] | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newRole, setNewRole] = useState<'manual_team' | 'viewer'>('viewer');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      setUsers(await listUsers());
      setError(null);
    } catch {
      setError('Could not load user accounts.');
      setUsers([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listUsers()
      .then((accounts) => {
        if (active) setUsers(accounts);
      })
      .catch(() => {
        if (active) {
          setError('Could not load user accounts.');
          setUsers([]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await registerUser({ username: username.trim(), password, role: newRole });
      setUsername('');
      setPassword('');
      setNotice('User account created. Share the credentials with the intended user.');
      await loadUsers();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Could not create the user account.');
    } finally {
      setSubmitting(false);
    }
  }

  function roleLabel(accountRole: AccountRole) {
    if (accountRole === 'super_admin') return 'Bootstrap admin';
    return accountRole === 'manual_team' ? 'Manual team (can edit)' : 'Viewer (read-only)';
  }

  return (
    <div>
      <PageHeader
        title="User access"
        description="Create credentials for staff. Viewers can see attendance and roster details but cannot change records."
      />

      <div className="grid items-start gap-5 lg:grid-cols-[24rem_1fr]">
        <Panel title="Register account">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="new-username" className="field-label">Username</label>
              <input id="new-username" required minLength={3} maxLength={50} pattern="[A-Za-z0-9_.-]+" autoComplete="off" value={username} onChange={(event) => setUsername(event.target.value)} className="field w-full" />
              <p className="mt-1 text-xs" style={{ color: 'var(--color-ink-faint)' }}>Use 3–50 letters, numbers, dots, dashes, or underscores.</p>
            </div>
            <div>
              <label htmlFor="new-password" className="field-label">Temporary password</label>
              <input id="new-password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="field w-full" />
              <p className="mt-1 text-xs" style={{ color: 'var(--color-ink-faint)' }}>At least 8 characters. Give credentials directly to the intended user.</p>
            </div>
            <div>
              <label htmlFor="new-role" className="field-label">Access</label>
              <select id="new-role" value={newRole} onChange={(event) => setNewRole(event.target.value as 'manual_team' | 'viewer')} className="field w-full">
                <option value="viewer">Viewer — view only</option>
                {role === 'super_admin' && <option value="manual_team">Manual team — review and edit</option>}
              </select>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            {notice && <Notice tone="ok">{notice}</Notice>}
            <button type="submit" disabled={submitting} className="btn btn-primary w-full">{submitting ? 'Registering…' : 'Register user'}</button>
          </form>
        </Panel>

        <section className="card overflow-hidden">
          <h2 className="border-b px-5 py-4 text-[0.95rem] font-bold" style={{ borderColor: 'var(--color-border-subtle)', color: 'var(--color-ink)' }}>Registered accounts</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Username</th><th>Access</th><th>Status</th></tr></thead>
              <tbody>
                {users === null && <SkeletonRows cols={3} rows={4} />}
                {(users ?? []).map((user) => (
                  <tr key={user.username}>
                    <td className="font-bold" style={{ color: 'var(--color-ink)' }}>{user.username}</td>
                    <td style={{ color: 'var(--color-ink-muted)' }}>{roleLabel(user.role)}</td>
                    <td>{user.is_active ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="mute">Inactive</StatusPill>}</td>
                  </tr>
                ))}
                {users !== null && users.length === 0 && <EmptyRow cols={3}>No accounts found.</EmptyRow>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
