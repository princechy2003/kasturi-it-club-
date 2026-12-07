import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';

const STATUS_PILL = { active: 'pill-open', completed: 'pill-voted', archived: 'pill-closed' };
const ROLE_LABEL = { leader: 'Leader', assistant_leader: 'Assistant Leader', member: 'Member' };

export default function Teams() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api.get('/teams').then(setData).catch((e) => setError(e.message));
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>Teams</div>
        {data.can_create && (
          <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
            + New Team
          </button>
        )}
      </div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        Temporary project teams — like a Hackathon Organizing Team or Website Project Team — separate from your
        permanent sub-group.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {data.teams.length === 0 ? (
          <div className="empty-state">
            {data.can_create ? "No teams yet — create one to get started." : "You're not part of any project team yet."}
          </div>
        ) : (
          data.teams.map((t) => (
            <Link to={`/teams/${t.id}`} key={t.id} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</div>
                <div className="muted">
                  {t.member_count} member{t.member_count === 1 ? '' : 's'}
                  {t.my_role ? ` · ${ROLE_LABEL[t.my_role]}` : ''}
                  {t.end_date ? ` · ends ${t.end_date}` : ''}
                </div>
              </div>
              <span className={'badge-pill ' + (STATUS_PILL[t.status] || 'pill-pending')}>{t.status}</span>
            </Link>
          ))
        )}
      </div>

      {creating && (
        <CreateTeamModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function CreateTeamModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', start_date: '', end_date: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/teams', form);
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New Project Team" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Team Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Hackathon Organizing Team" />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <div className="field">
        <label>Start Date</label>
        <input type="date" value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} />
      </div>
      <div className="field">
        <label>End Date</label>
        <input type="date" value={form.end_date} onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))} />
      </div>
      <p className="muted" style={{ fontSize: 12 }}>You'll automatically become this team's leader.</p>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Creating…' : 'Create Team'}
      </button>
    </Modal>
  );
}
