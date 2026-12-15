import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

function toLocalInput(dt) {
  if (!dt) return '';
  const d = new Date(dt);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const APPROVAL_PILL = { pending: 'pill-pending', approved: 'pill-open', rejected: 'pill-lapsed' };

export default function AdminEvents() {
  const [events, setEvents] = useState(null);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [reporting, setReporting] = useState(null);

  useEffect(() => {
    load();
    api.get('/admin/events/categories').then((d) => setCategories(d.categories));
  }, []);

  function load() {
    api
      .get('/admin/events')
      .then((d) => setEvents(d.events))
      .catch((e) => setError(e.message));
  }

  async function remove(id) {
    if (!confirm('Delete this event?')) return;
    await api.del(`/admin/events/${id}`);
    load();
  }

  async function decide(id, action) {
    try {
      await api.post(`/admin/events/${id}/${action}`, {});
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !events) return <div className="alert alert-error">{error}</div>;
  if (!events) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Events
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New Event
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {events.length === 0 ? (
          <div className="empty-state">No events yet.</div>
        ) : (
          events.map((ev) => (
            <div className="list-row" key={ev.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {ev.title} {ev.category_name && <span className="muted">· {ev.category_name}</span>}
                </div>
                <div className="muted">
                  {new Date(ev.starts_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                  {ev.going_count} going · {ev.checkin_count} checked in
                  {ev.fee_amount != null ? ` · ₹${Number(ev.fee_amount).toFixed(2)} fee` : ''}
                </div>
              </div>
              {ev.approval_status === 'pending' && <span className="badge-pill pill-pending">Awaiting Approval</span>}
              <span className={'badge-pill ' + (ev.status === 'published' ? 'pill-open' : ev.status === 'cancelled' ? 'pill-closed' : 'pill-pending')}>
                {ev.status}
              </span>
              {ev.approval_status === 'pending' && (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => decide(ev.id, 'approve')}>
                    Approve
                  </button>
                  <button className="btn btn-sm btn-outline" onClick={() => decide(ev.id, 'reject')}>
                    Reject
                  </button>
                </>
              )}
              <button className="btn btn-sm btn-secondary" onClick={() => setViewing(ev.id)}>
                RSVPs
              </button>
              <button className="btn btn-sm btn-outline" onClick={() => setReporting(ev.id)}>
                Report
              </button>
              <button className="icon-btn" onClick={() => setEditing(ev)}>
                ✏️
              </button>
              <button className="icon-btn" onClick={() => remove(ev.id)}>
                🗑️
              </button>
            </div>
          ))
        )}
      </div>

      {editing && (
        <EventModal event={editing === 'new' ? null : editing} categories={categories} onClose={() => setEditing(null)} onSaved={load} />
      )}
      {viewing && <EventRosterModal eventId={viewing} onClose={() => setViewing(null)} onChanged={load} />}
      {reporting && <EventReportModal eventId={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}

function EventModal({ event, categories, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: event?.title || '',
    description: event?.description || '',
    location: event?.location || '',
    event_type: event?.event_type || 'physical',
    meeting_link: event?.meeting_link || '',
    starts_at: toLocalInput(event?.starts_at) || '',
    ends_at: toLocalInput(event?.ends_at) || '',
    registration_deadline: toLocalInput(event?.registration_deadline) || '',
    capacity: event?.capacity || '',
    fee_amount: event?.fee_amount ?? '',
    budget_amount: event?.budget_amount ?? '',
    category_id: event?.category_id || '',
    organizing_committee: event?.organizing_committee || '',
    requires_approval: event?.requires_approval ? true : false,
    status: event?.status || 'published',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (event) {
        await api.put(`/admin/events/${event.id}`, form);
      } else {
        await api.post('/admin/events', form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={event ? 'Edit Event' : 'New Event'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </div>
      <div className="field">
        <label>Category</label>
        <select value={form.category_id} onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}>
          <option value="">— None —</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <div className="field">
        <label>Starts</label>
        <input type="datetime-local" value={form.starts_at} onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))} />
      </div>
      <div className="field">
        <label>Ends</label>
        <input type="datetime-local" value={form.ends_at} onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))} />
      </div>
      <div className="field">
        <label>Registration Deadline (optional)</label>
        <input
          type="datetime-local"
          value={form.registration_deadline}
          onChange={(e) => setForm((f) => ({ ...f, registration_deadline: e.target.value }))}
        />
      </div>
      <div className="field">
        <label>Format</label>
        <select value={form.event_type} onChange={(e) => setForm((f) => ({ ...f, event_type: e.target.value }))}>
          <option value="physical">Physical</option>
          <option value="online">Online</option>
          <option value="hybrid">Hybrid</option>
        </select>
      </div>
      {form.event_type !== 'physical' && (
        <div className="field">
          <label>Meeting Link</label>
          <input value={form.meeting_link} onChange={(e) => setForm((f) => ({ ...f, meeting_link: e.target.value }))} />
        </div>
      )}
      {form.event_type !== 'online' && (
        <div className="field">
          <label>Location</label>
          <input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
        </div>
      )}
      <div className="field">
        <label>Capacity (blank = unlimited)</label>
        <input type="number" value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))} />
      </div>
      <div className="field">
        <label>Registration Fee (blank = free)</label>
        <input type="number" step="0.01" value={form.fee_amount} onChange={(e) => setForm((f) => ({ ...f, fee_amount: e.target.value }))} />
      </div>
      <div className="field">
        <label>Budget</label>
        <input type="number" step="0.01" value={form.budget_amount} onChange={(e) => setForm((f) => ({ ...f, budget_amount: e.target.value }))} />
      </div>
      <div className="field">
        <label>Organizing Committee / Team</label>
        <input value={form.organizing_committee} onChange={(e) => setForm((f) => ({ ...f, organizing_committee: e.target.value }))} />
      </div>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input
          type="checkbox"
          checked={form.requires_approval}
          onChange={(e) => setForm((f) => ({ ...f, requires_approval: e.target.checked }))}
        />
        Requires approval before publishing, and each registrant must be individually confirmed
      </label>
      <div className="field">
        <label>Status</label>
        <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} disabled={form.requires_approval}>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {form.requires_approval && <div className="field-hint">Stays a draft until an admin/president approves it.</div>}
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}

function EventRosterModal({ eventId, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [file, setFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importError, setImportError] = useState('');

  function reload() {
    api.get(`/admin/events/${eventId}`).then(setData);
  }

  useEffect(reload, [eventId]);

  async function checkin(userId) {
    await api.post(`/admin/events/${eventId}/checkin`, { user_id: userId });
    reload();
  }

  async function importSheet() {
    if (!file) {
      setImportError('Choose an Excel or CSV file first.');
      return;
    }
    setImporting(true);
    setImportError('');
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const result = await api.post(`/admin/events/${eventId}/checkin-import`, fd, { isForm: true });
      setImportResult(result);
      setFile(null);
      reload();
      if (onChanged) onChanged();
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function decide(userId, action) {
    await api.post(`/events/${eventId}/rsvps/${userId}/${action}`, {});
    reload();
    onChanged();
  }

  if (!data) return <Modal title="Loading…" onClose={onClose}><Loading /></Modal>;

  const checkedInIds = new Set(data.checkins.map((c) => c.user_id));

  return (
    <Modal title={data.event.title} onClose={onClose}>
      <div className="section-title" style={{ marginTop: 0 }}>
        Import Google Form data
      </div>
      <div className="field">
        <label>Excel (.xlsx/.xls) or CSV file from Google Forms</label>
        <input
          type="file"
          accept=".xlsx,.xls,.csv,.tsv"
          onChange={(e) => {
            setFile(e.target.files[0] || null);
            setImportResult(null);
            setImportError('');
          }}
        />
        <div className="field-hint">Rows are matched to members by email, member ID or full name, then marked checked in.</div>
      </div>
      <button className="btn btn-sm btn-primary" disabled={importing || !file} onClick={importSheet}>
        {importing ? 'Uploading…' : 'Upload & Check In'}
      </button>
      {importError && <div className="alert alert-error" style={{ marginTop: 8 }}>{importError}</div>}
      {importResult && (
        <div className="alert alert-success" style={{ marginTop: 8 }}>
          {importResult.checked_in} marked checked in.
          {importResult.already_checked_in > 0 ? ` ${importResult.already_checked_in} already checked in.` : ''}
          {importResult.unmatched_count > 0 ? ` ${importResult.unmatched_count} not matched to a member.` : ''}
          {importResult.unmatched?.length > 0 && (
            <div className="muted" style={{ marginTop: 4 }}>
              Not found: {importResult.unmatched.map((u) => u.name || u.email || u.member_id).filter(Boolean).join(', ')}
            </div>
          )}
        </div>
      )}

      <div className="section-title">Checked in ({data.checkins.length})</div>
      {data.checkins.length === 0 ? (
        <div className="empty-state">No one checked in yet.</div>
      ) : (
        data.checkins.map((c) => (
          <div className="list-row" key={c.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.full_name}</div>
              <div className="muted">
                {c.member_id} · {new Date(c.checked_in_at).toLocaleString()}
              </div>
            </div>
            <span className="badge-pill pill-voted">Checked in</span>
          </div>
        ))
      )}

      <div className="section-title">RSVPs</div>
      {data.rsvps.length === 0 ? (
        <div className="empty-state">No RSVPs yet.</div>
      ) : (
        data.rsvps.map((r) => (
          <div className="list-row" key={r.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{r.full_name}</div>
              <div className="muted">
                {r.status}
                {r.fee_status && r.fee_status !== 'not_required' ? ` · fee: ${r.fee_status}` : ''}
              </div>
            </div>
            {r.status === 'pending' && (
              <>
                <button className="btn btn-sm btn-primary" onClick={() => decide(r.user_id, 'confirm')}>
                  Confirm
                </button>
                <button className="btn btn-sm btn-outline" onClick={() => decide(r.user_id, 'reject')}>
                  Reject
                </button>
              </>
            )}
            {r.status === 'going' && !checkedInIds.has(r.user_id) && (
              <button className="btn btn-sm btn-primary" onClick={() => checkin(r.user_id)}>
                Check In
              </button>
            )}
            {checkedInIds.has(r.user_id) && <span className="badge-pill pill-voted">Checked in</span>}
          </div>
        ))
      )}
    </Modal>
  );
}

function EventReportModal({ eventId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/admin/events/${eventId}/report`).then(setData).catch((e) => setError(e.message));
  }, [eventId]);

  if (error) return <Modal title="Report" onClose={onClose}><div className="alert alert-error">{error}</div></Modal>;
  if (!data) return <Modal title="Loading…" onClose={onClose}><Loading /></Modal>;

  return (
    <Modal title={`Report — ${data.event.title}`} onClose={onClose}>
      <div className="stat-row" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="stat-card"><div className="stat-value">{data.rsvps.going}</div><div className="muted">Going</div></div>
        <div className="stat-card"><div className="stat-value">{data.attendance.checked_in}</div><div className="muted">Checked In</div></div>
        <div className="stat-card">
          <div className="stat-value">{data.attendance.attendance_rate != null ? `${data.attendance.attendance_rate}%` : '—'}</div>
          <div className="muted">Attendance Rate</div>
        </div>
      </div>
      <p className="muted">
        Waitlisted: {data.rsvps.waitlisted} · Pending: {data.rsvps.pending} · Rejected: {data.rsvps.rejected} · Cancelled:{' '}
        {data.rsvps.cancelled}
      </p>
      <div className="section-title">Feedback</div>
      <p className="muted">
        {data.feedback.count} response{data.feedback.count === 1 ? '' : 's'}
        {data.feedback.average_rating != null ? ` · average rating ${data.feedback.average_rating}/5` : ''}
      </p>
      {(data.feedback.responses || []).map((f, i) => (
        <div key={i} className="list-row">
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {f.full_name} · {f.rating}/5
            </div>
            <div className="muted">{f.comment || 'No comment.'}</div>
            <div className="muted" style={{ fontSize: 11 }}>
              {new Date(f.created_at).toLocaleDateString()}
            </div>
          </div>
        </div>
      ))}
    </Modal>
  );
}
