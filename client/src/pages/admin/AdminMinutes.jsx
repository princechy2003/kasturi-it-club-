import { useEffect, useState } from 'react';
import { NotebookPen, Plus } from 'lucide-react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function AdminMinutes() {
  const { member } = useAuth();
  const canEdit = member.roles.includes('admin') || member.roles.includes('secretary');
  const [minutes, setMinutes] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/officer/minutes')
      .then((d) => setMinutes(d.minutes))
      .catch((e) => setError(e.message));
  }

  async function remove(id) {
    if (!confirm('Delete these minutes?')) return;
    await api.del(`/officer/minutes/${id}`);
    load();
  }

  if (error && !minutes) return <div className="alert alert-error">{error}</div>;
  if (!minutes) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <NotebookPen size={22} /> Meeting Minutes
        </div>
        {canEdit && (
          <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} style={{ marginRight: 4 }} /> New Minutes
          </button>
        )}
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {minutes.length === 0 ? (
          <div className="empty-state">No meeting minutes recorded yet.</div>
        ) : (
          minutes.map((m) => (
            <div className="list-row" key={m.id} style={{ cursor: 'pointer' }} onClick={() => setViewing(m)}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{m.title}</div>
                <div className="muted">
                  {new Date(m.meeting_date).toLocaleDateString(undefined, { dateStyle: 'medium' })} · {m.author_name}
                </div>
              </div>
              <span className={'badge-pill ' + (m.status === 'published' ? 'pill-voted' : 'pill-pending')}>{m.status}</span>
            </div>
          ))
        )}
      </div>

      {editing && <MinutesModal minute={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
      {viewing && (
        <Modal title={viewing.title} onClose={() => setViewing(null)}>
          <p className="muted">{new Date(viewing.meeting_date).toLocaleDateString(undefined, { dateStyle: 'full' })}</p>
          {viewing.attendees && (
            <>
              <h3>Attendees</h3>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{viewing.attendees}</p>
            </>
          )}
          {viewing.agenda && (
            <>
              <h3>Agenda</h3>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{viewing.agenda}</p>
            </>
          )}
          {viewing.notes && (
            <>
              <h3>Notes</h3>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{viewing.notes}</p>
            </>
          )}
          {viewing.decisions && (
            <>
              <h3>Decisions</h3>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{viewing.decisions}</p>
            </>
          )}
          {canEdit && (
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setEditing(viewing);
                  setViewing(null);
                }}
              >
                Edit
              </button>
              <button
                className="btn btn-sm btn-danger"
                onClick={() => {
                  remove(viewing.id);
                  setViewing(null);
                }}
              >
                Delete
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function MinutesModal({ minute, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: minute?.title || '',
    meeting_date: minute?.meeting_date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    attendees: minute?.attendees || '',
    agenda: minute?.agenda || '',
    notes: minute?.notes || '',
    decisions: minute?.decisions || '',
    status: minute?.status || 'draft',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (minute) {
        await api.put(`/officer/minutes/${minute.id}`, form);
      } else {
        await api.post('/officer/minutes', form);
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
    <Modal title={minute ? 'Edit Minutes' : 'New Meeting Minutes'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Weekly Officer Meeting" />
      </div>
      <div className="field">
        <label>Meeting Date</label>
        <input type="date" value={form.meeting_date} onChange={(e) => setForm((f) => ({ ...f, meeting_date: e.target.value }))} />
      </div>
      <div className="field">
        <label>Attendees</label>
        <textarea rows={2} value={form.attendees} onChange={(e) => setForm((f) => ({ ...f, attendees: e.target.value }))} />
      </div>
      <div className="field">
        <label>Agenda</label>
        <textarea rows={2} value={form.agenda} onChange={(e) => setForm((f) => ({ ...f, agenda: e.target.value }))} />
      </div>
      <div className="field">
        <label>Notes</label>
        <textarea rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
      </div>
      <div className="field">
        <label>Decisions Made</label>
        <textarea rows={2} value={form.decisions} onChange={(e) => setForm((f) => ({ ...f, decisions: e.target.value }))} />
      </div>
      <div className="field">
        <label>Status</label>
        <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </select>
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
