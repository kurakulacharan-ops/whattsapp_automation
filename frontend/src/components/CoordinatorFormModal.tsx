import { useState } from 'react';
import axios from 'axios';
import { createCoordinator, updateCoordinator } from '../api/coordinators';
import type { Coordinator } from '../types';

const inputStyle = {
  background: 'var(--color-surface-sunken)',
  borderColor: 'var(--color-border)',
  color: 'var(--color-ink)',
};

export function CoordinatorFormModal({
  coordinator,
  onClose,
  onSaved,
}: {
  coordinator?: Coordinator;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(coordinator?.name ?? '');
  const [role, setRole] = useState<'PC' | 'TRAINEE'>(coordinator?.role ?? 'PC');
  const [phoneDigits, setPhoneDigits] = useState((coordinator?.phone_number ?? '').replace(/^91/, '').slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneValid = phoneDigits.length === 10;

  function handlePhoneChange(raw: string) {
    setPhoneDigits(raw.replace(/\D/g, '').slice(0, 10));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        phone_number: `91${phoneDigits}`,
        role,
      };
      if (coordinator) {
        await updateCoordinator(coordinator.pc_id, payload);
      } else {
        await createCoordinator(payload);
      }
      onSaved();
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Could not save. Check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div
        className="modal w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto"
      >
        <h2 className="text-lg font-extrabold mb-4" style={{ color: 'var(--color-ink)' }}>
          {coordinator ? `Edit ${coordinator.pc_id}` : 'Add project co-ordinator or trainee'}
        </h2>

        {!coordinator && <>
          <label className="field-label">Person type *</label>
          <select value={role} onChange={(event) => setRole(event.target.value as 'PC' | 'TRAINEE')} className="w-full mb-4 px-3 py-2 rounded-md text-sm border" style={inputStyle}>
            <option value="PC">Project Co-ordinator</option>
            <option value="TRAINEE">Trainee</option>
          </select>
        </>}

        <label className="field-label">
          Name *
        </label>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z ]/g, ''))}
          className="w-full mb-4 px-3 py-2 rounded-md text-sm border"
          style={inputStyle}
        />

        <label className="field-label">
          Phone *
        </label>
        <div
          className="flex items-center rounded-md border overflow-hidden"
          style={{ borderColor: inputStyle.borderColor, background: inputStyle.background }}
        >
          <span
            className="px-3 py-2 text-sm border-r"
            style={{ borderColor: inputStyle.borderColor, color: 'var(--color-ink-muted)' }}
          >
            +91
          </span>
          <input
            value={phoneDigits}
            onChange={(e) => handlePhoneChange(e.target.value)}
            inputMode="numeric"
            placeholder="10-digit number"
            className="flex-1 min-w-0 px-3 py-2 text-sm outline-none"
            style={{ background: 'transparent', color: 'var(--color-ink)' }}
          />
        </div>
        <p className="text-xs mt-1" style={{ color: 'var(--color-ink-faint)' }}>
          {role === 'TRAINEE' ? 'Standalone trainee: no reporting co-ordinator and no participants under them. Attendance is managed with Project Co-ordinator attendance.' : 'Project coordinators manage teams and do not submit attendance.'}
        </p>
        {phoneDigits.length > 0 && !phoneValid && (
          <p className="text-xs mt-1" style={{ color: 'var(--color-absent)' }}>
            Enter all 10 digits.
          </p>
        )}

        {error && (
          <p className="text-xs mb-3" style={{ color: 'var(--color-absent)' }}>
            {error}
          </p>
        )}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn btn-ghost">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!name.trim() || !phoneValid || saving}
            className="btn btn-primary"
          >
            {saving ? 'Saving…' : coordinator ? 'Save changes' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}