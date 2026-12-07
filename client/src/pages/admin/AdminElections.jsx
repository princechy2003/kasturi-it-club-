import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminElections() {
  const [elections, setElections] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/elections')
      .then((d) => setElections(d.elections))
      .catch((e) => setError(e.message));
  }

  if (error && !elections) return <div className="alert alert-error">{error}</div>;
  if (!elections) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Elections
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
          + New Election
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {elections.length === 0 ? (
          <div className="empty-state">No elections yet.</div>
        ) : (
          elections.map((e) => (
            <div className="list-row" key={e.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div>
                <div className="muted">
                  {e.position_count} positions · {e.candidate_count} candidates · {e.votes_cast} votes cast
                </div>
              </div>
              <span className={'badge-pill ' + (e.status === 'open' ? 'pill-open' : e.status === 'closed' ? 'pill-closed' : 'pill-pending')}>
                {e.status}
              </span>
              <Link to={`/admin/elections/${e.id}`} className="btn btn-sm btn-outline">
                Manage
              </Link>
            </div>
          ))
        )}
      </div>

      {creating && <CreateElectionModal onClose={() => setCreating(false)} onSaved={load} />}
    </div>
  );
}

function CreateElectionModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ title: '', type: 'club_election', candidacy_open: false, require_all_positions: true, allow_self_vote: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/elections', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New Election" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </div>
      <div className="field">
        <label>Type</label>
        <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
          <option value="club_election">Club Election</option>
          <option value="teacher_vote">Teacher Vote</option>
          <option value="custom">Custom</option>
        </select>
      </div>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input type="checkbox" checked={form.candidacy_open} onChange={(e) => setForm((f) => ({ ...f, candidacy_open: e.target.checked }))} />
        Allow self-nomination
      </label>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input
          type="checkbox"
          checked={form.require_all_positions}
          onChange={(e) => setForm((f) => ({ ...f, require_all_positions: e.target.checked }))}
        />
        Require a vote for every position
      </label>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input type="checkbox" checked={form.allow_self_vote} onChange={(e) => setForm((f) => ({ ...f, allow_self_vote: e.target.checked }))} />
        Allow candidates to vote for themselves
      </label>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save} style={{ marginTop: 10 }}>
        Create Election
      </button>
    </Modal>
  );
}
