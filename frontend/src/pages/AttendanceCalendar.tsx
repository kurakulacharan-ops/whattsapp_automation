import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { EmptyRow, Notice, PageHeader, Panel, SkeletonRows } from '../components/ui';
import { deleteCalendarEvent, getAttendanceCalendar, saveCalendarEvent, type AttendanceCalendarEvent } from '../api/attendance';

const EVENT_LABELS: Record<AttendanceCalendarEvent['kind'], string> = {
  holiday: 'Holiday', weekoff: 'Week-off', other: 'Other non-working day', working_day: 'Working-day exception',
};
const EVENT_OPTIONS: AttendanceCalendarEvent['kind'][] = ['weekoff', 'holiday', 'other', 'working_day'];
// How each entry type is coloured. Matches the attendance code legend used everywhere else.
const KIND_STYLE: Record<AttendanceCalendarEvent['kind'], { bg: string; fg: string }> = {
  holiday: { bg: '#b7e4c7', fg: '#14532d' },
  weekoff: { bg: '#ffe08a', fg: '#704d00' },
  other: { bg: '#ece6f7', fg: '#5b3f9a' },
  working_day: { bg: '#d6e6fa', fg: '#164f92' },  // blue so it can't be confused with holiday green
};
const WEEKDAY_HEADS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const isSunday = (date: string) => Boolean(date) && new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
const changedAtInIndia = (value?: string) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
};

export function AttendanceCalendarPage() {
  const [monthDate, setMonthDate] = useState(() => `${todayInIndia().slice(0, 7)}-01`);
  const [events, setEvents] = useState<AttendanceCalendarEvent[]>([]);
  const [eventDate, setEventDate] = useState(todayInIndia);
  const [eventKind, setEventKind] = useState<AttendanceCalendarEvent['kind']>('weekoff');
  const [eventName, setEventName] = useState('');
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCalendar, setShowCalendar] = useState(false);
  const month = Number(monthDate.slice(5, 7));
  const year = Number(monthDate.slice(0, 4));
  const selectedSunday = isSunday(eventDate);
  const selectedDateHasEntry = events.some((item) => item.event_date === eventDate);
  const weekoffAlreadyDefaulted = selectedSunday && eventKind === 'weekoff' && !selectedDateHasEntry;
  const eventOptions = EVENT_OPTIONS.filter((kind) => kind !== 'working_day' || selectedSunday || eventKind === 'working_day');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await getAttendanceCalendar(month, year);
      setEvents(result.events);
    } catch { setError('Could not load the attendance calendar.'); }
    finally { setLoading(false); }
  }, [month, year]);

  useEffect(() => { void load(); }, [load]);

  async function submitEvent(event: React.FormEvent) {
    event.preventDefault();
    if (!eventDate || !eventName.trim()) return;
    if (eventKind === 'working_day' && !selectedSunday) {
      setError('A Working-day exception can only be added to a Sunday.');
      return;
    }
    if (weekoffAlreadyDefaulted) {
      setError('Sunday is already a week-off by default. Add another date-specific entry only if needed.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      const movingDate = Boolean(editingDate && editingDate !== eventDate);
      if (movingDate) {
        const targetMonth = await getAttendanceCalendar(Number(eventDate.slice(5, 7)), Number(eventDate.slice(0, 4)));
        if (targetMonth.events.some((item) => item.event_date === eventDate)) {
          setError('That date already has a calendar entry. Edit or remove it first.');
          return;
        }
      }
      const saved = await saveCalendarEvent({ event_date: eventDate, kind: eventKind, name: eventName.trim() });
      if (movingDate && editingDate) {
        try {
          await deleteCalendarEvent(editingDate);
        } catch {
          await deleteCalendarEvent(eventDate);
          throw new Error('Could not move the calendar entry. The original entry was kept.');
        }
      }
      setEventName('');
      setEditingDate(null);
      setNotice(movingDate ? 'Calendar entry updated and moved.' : editingDate ? 'Calendar entry updated.' : 'Calendar date saved.');
      setMonthDate(`${eventDate.slice(0, 7)}-01`);
      setEvents((current) => [saved, ...current.filter((item) => item.event_date !== saved.event_date && item.event_date !== editingDate)]
        .sort((left, right) => left.event_date.localeCompare(right.event_date)));
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save the calendar date.'); }
    finally { setSaving(false); }
  }

  function cancelEdit() {
    setEditingDate(null);
    setEventDate(todayInIndia());
    setEventKind('weekoff');
    setEventName('');
    setError('');
    setNotice('');
  }

  async function removeEvent(date: string) {
    setError(''); setNotice('');
    try { await deleteCalendarEvent(date); setNotice('Calendar date removed.'); await load(); }
    catch { setError('Could not remove the calendar date.'); }
  }

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(year, month - 1 + delta, 1));
    setMonthDate(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`);
  };
  const monthTitle = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
  const leadingBlanks = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const eventByDate = new Map(events.map((item) => [item.event_date, item]));
  const today = todayInIndia();

  return <section>
    <PageHeader
      title="Holiday & Week-off Calendar"
      description="Sunday is always a week-off by default. To make one particular Sunday a working day, add a Working-day exception for that date. Extra week-offs and holidays can also be added by date."
    />

    {error && <Notice tone="error">{error}</Notice>}
    {notice && <Notice tone="ok">{notice}</Notice>}

    <div className="mb-4 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--color-accent-bg)', color: 'var(--color-accent)' }}>
      <strong>Default: Sundays are week-offs.</strong> This default stays on. A Working-day exception changes only the selected Sunday.
    </div>

    <button
      type="button"
      onClick={() => setShowCalendar((visible) => !visible)}
      aria-expanded={showCalendar}
      className="card mb-2 flex w-full items-center justify-between px-4 py-3 text-left text-sm font-bold"
      style={{ color: 'var(--color-ink)' }}
    >
      Calendar & date entry · {monthTitle}
      {showCalendar ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </button>
    {showCalendar && <div className="grid items-start gap-4 lg:grid-cols-[1fr_24rem]">
      <div>
      <Panel
        title={monthTitle}
        subtitle="Click a day to use it in the form"
        action={
          <div className="flex items-center gap-1">
            <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft size={18} /></button>
            <input aria-label="Calendar month" type="month" value={monthDate.slice(0, 7)} onChange={(e) => e.target.value && setMonthDate(`${e.target.value}-01`)} className="field" />
            <button type="button" className="icon-btn" aria-label="Next month" onClick={() => shiftMonth(1)}><ChevronRight size={18} /></button>
          </div>
        }
      >
        <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`Calendar for ${monthTitle}`}>
          {WEEKDAY_HEADS.map((d, i) => (
            <div key={d} className="pb-1 text-center text-[11px] font-bold" style={{ color: i === 0 ? 'var(--color-accent)' : 'var(--color-ink-faint)' }}>{d}</div>
          ))}
          {Array.from({ length: leadingBlanks }, (_, i) => <div key={`b${i}`} />)}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const date = `${monthDate.slice(0, 7)}-${String(day).padStart(2, '0')}`;
            const entry = eventByDate.get(date);
            const sunday = isSunday(date);
            const meta = entry ? KIND_STYLE[entry.kind] : sunday ? KIND_STYLE.weekoff : null;
            const isDefaultSunday = !entry && sunday;
            const selected = date === eventDate;
            const label = entry ? `${EVENT_LABELS[entry.kind]}: ${entry.name}` : sunday ? 'Week-off (default Sunday)' : 'Working day';
            return (
              <button
                key={date}
                type="button"
                onClick={() => { setEventDate(date); if (editingDate) setEditingDate(null); }}
                title={`${date} · ${label}`}
                aria-label={`${date}, ${label}`}
                aria-pressed={selected}
                className="relative flex min-h-10 flex-col items-start justify-between rounded-lg p-1.5 text-left text-xs transition-colors hover:brightness-95"
                style={{
                  background: meta ? meta.bg : '#fff',
                  color: meta ? meta.fg : 'var(--color-ink)',
                  border: selected ? '2px solid var(--color-accent)' : '1px solid var(--color-border-subtle)',
                  opacity: isDefaultSunday ? 0.9 : 1,
                  boxShadow: date === today ? 'inset 0 0 0 2px var(--color-navy)' : undefined,
                }}
              >
                <span className="text-xs font-extrabold">{day}</span>
                {entry && <span className="w-full truncate text-[10px] font-extrabold leading-tight">{entry.name}</span>}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
          {(['holiday', 'weekoff', 'other', 'working_day'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--color-ink-muted)' }}>
              <span className="h-3 w-3 rounded" style={{ background: KIND_STYLE[k].bg, border: '1px solid var(--color-border)' }} />
              {EVENT_LABELS[k]}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--color-ink-muted)' }}>
            <span className="h-3 w-3 rounded" style={{ boxShadow: 'inset 0 0 0 2px var(--color-navy)' }} /> Today
          </span>
        </div>
      </Panel>
      </div>

      <Panel title={editingDate ? `Editing entry for ${editingDate}` : 'Add a calendar date'} subtitle={editingDate ? 'Change the date, type, or note, then select Update entry. Cancel edit discards your form changes.' : 'Use Edit beside an entry to change its date, type, or note. Use Remove to undo it.'}>
        <form onSubmit={(event) => void submitEvent(event)} className="space-y-4">
          <label className="block"><span className="field-label">Date</span>
            <input required type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="field w-full" /></label>
          <label className="block"><span className="field-label">Type</span>
            <select value={eventKind} onChange={(e) => setEventKind(e.target.value as AttendanceCalendarEvent['kind'])} className="field w-full">{eventOptions.map((value) => <option key={value} value={value}>{EVENT_LABELS[value]}</option>)}</select></label>
          <label className="block"><span className="field-label">Name / note</span>
            <input required maxLength={120} value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="For example, Diwali" className="field w-full" /></label>
          <div className="flex gap-2">
            <button disabled={saving || weekoffAlreadyDefaulted || (eventKind === 'working_day' && !selectedSunday)} className="btn btn-primary flex-1">{saving ? 'Saving…' : editingDate ? 'Update entry' : 'Save date'}</button>
            {editingDate && <button type="button" disabled={saving} onClick={cancelEdit} className="btn btn-secondary">Cancel edit</button>}
          </div>
        </form>
        {selectedSunday && eventKind === 'weekoff' && !selectedDateHasEntry && <p className="mt-3 text-xs" style={{ color: 'var(--color-ink-muted)' }}>This Sunday is already a week-off by default. To make it a working day, choose Working-day exception.</p>}
        {eventKind === 'working_day' && !selectedSunday && <p className="mt-3 text-xs font-semibold" style={{ color: 'var(--color-absent)' }}>Working-day exceptions apply only to Sundays. This selected date is not a Sunday.</p>}
      </Panel>
    </div>}

    <div className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4" style={{ borderColor: 'var(--color-border-subtle)' }}>
        <h2 className="text-[0.95rem] font-bold" style={{ color: 'var(--color-ink)' }}>Date entries <span className="text-xs font-semibold" style={{ color: 'var(--color-ink-faint)' }}>({events.length})</span></h2>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr>{['Date', 'Type', 'Name / note', 'Last changed by', 'Last changed (IST)', 'Action'].map((heading) => <th key={heading} className={heading === 'Action' ? 'text-right' : ''}>{heading}</th>)}</tr></thead>
          <tbody>
            {loading && events.length === 0 && <SkeletonRows cols={6} rows={3} />}
            {events.map((event) => {
              const meta = KIND_STYLE[event.kind];
              return <tr key={event.event_date}>
                <td className="font-bold">{event.event_date}</td>
                <td><span className="pill" style={{ background: meta.bg, color: meta.fg }}>{EVENT_LABELS[event.kind]}</span></td>
                <td className="text-sm font-semibold">{event.name || '—'}</td>
                <td style={{ color: 'var(--color-ink-muted)' }}>{event.updated_by || event.created_by || '—'}</td>
                <td style={{ color: 'var(--color-ink-muted)' }}>{changedAtInIndia(event.updated_at_utc)}</td>
                <td className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => { setEventDate(event.event_date); setEventKind(event.kind); setEventName(event.name); setEditingDate(event.event_date); setError(''); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="btn btn-ghost btn-sm"><Pencil size={13} /> Edit</button>
                    <button onClick={() => void removeEvent(event.event_date)} className="btn btn-danger btn-sm"><Trash2 size={13} /> Remove</button>
                  </div>
                </td>
              </tr>;
            })}
            {!loading && !events.length && <EmptyRow cols={6}>No date-specific entries for this month. Sundays are still week-offs by default.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </div>
  </section>;
}
