import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminBadges() {
  const [badges, setBadges] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [awarding, setAwarding] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/badges')
      .then((d) => setBadges(d.badges))
      .catch((e) => setError(e.message));
  }

  async function remove(id) {
    if (!confirm('Delete this badge?')) return;
    await api.del(`/admin/badges/${id}`);
    load();
  }

  if (error && !badges) return <div className="alert alert-error">{error}</div>;
  if (!badges) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Badges
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New Badge
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {badges.map((b) => (
          <div className="list-row" key={b.id}>
            <div style={{ fontSize: 22 }}>{b.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</div>
              <div className="muted">{b.category}</div>
            </div>
            <button className="btn btn-sm btn-secondary" onClick={() => setAwarding(b)}>
              Award
            </button>
            <button className="icon-btn" onClick={() => setEditing(b)}>
              ✏️
            </button>
            <button className="icon-btn" onClick={() => remove(b.id)}>
              🗑️
            </button>
          </div>
        ))}
      </div>

      {editing && <BadgeModal badge={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
      {awarding && <AwardModal badge={awarding} onClose={() => setAwarding(null)} />}
    </div>
  );
}

function BadgeModal({ badge, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: badge?.name || '',
    description: badge?.description || '',
    category: badge?.category || '',
    icon: badge?.icon || '🏅',
    requirement: badge?.requirement || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (badge) {
        await api.put(`/admin/badges/${badge.id}`, form);
      } else {
        await api.post('/admin/badges', form);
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
    <Modal title={badge ? 'Edit Badge' : 'New Badge'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Icon (emoji)</label>
        <input value={form.icon} onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))} />
      </div>
      <div className="field">
        <label>Category</label>
        <input value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <div className="field">
        <label>Requirement (internal note)</label>
        <input value={form.requirement} onChange={(e) => setForm((f) => ({ ...f, requirement: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}

function AwardModal({ badge, onClose }) {
  const [members, setMembers] = useState([]);
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/officer/directory').then((d) => setMembers(d.members));
  }, []);

  async function award() {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/admin/badges/${badge.id}/award`, { user_id: Number(userId), reason });
      setSuccess('Badge awarded.');
      setUserId('');
      setReason('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Award "${badge.name}"`} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}
      <div className="field">
        <label>Member</label>
        <select value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Select…</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name} ({m.member_id})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Reason (optional)</label>
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy || !userId} onClick={award}>
        Award Badge
      </button>
    </Modal>
  );
}
