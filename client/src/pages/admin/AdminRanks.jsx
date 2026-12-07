import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminRanks() {
  const [ranks, setRanks] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/ranks')
      .then((d) => setRanks(d.ranks))
      .catch((e) => setError(e.message));
    api.get('/admin/ranks/pending/list').then((d) => setPending(d.pending));
  }

  async function approve(id) {
    await api.post(`/admin/ranks/pending/${id}/approve`, {});
    load();
  }
  async function reject(id) {
    await api.post(`/admin/ranks/pending/${id}/reject`, {});
    load();
  }
  async function remove(id) {
    if (!confirm('Delete this rank?')) return;
    await api.del(`/admin/ranks/${id}`);
    load();
  }

  if (error && !ranks) return <div className="alert alert-error">{error}</div>;
  if (!ranks) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Ranks
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New Rank
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {pending && pending.length > 0 && (
        <>
          <div className="section-title">Pending Approval</div>
          <div className="card">
            {pending.map((p) => (
              <div className="list-row" key={p.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {p.icon} {p.full_name} → {p.rank_name}
                  </div>
                  <div className="muted">{p.points_at_evaluation} points</div>
                </div>
                <button className="btn btn-sm btn-primary" onClick={() => approve(p.id)}>
                  Approve
                </button>
                <button className="btn btn-sm btn-outline" onClick={() => reject(p.id)}>
                  Reject
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">All Ranks</div>
      <div className="card">
        {ranks.map((r) => (
          <div className="list-row" key={r.id}>
            <div style={{ fontSize: 22 }}>{r.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</div>
              <div className="muted">
                Level {r.level} · {r.min_points}+ pts {r.auto_approve ? '· auto-approve' : ''}
              </div>
            </div>
            <button className="icon-btn" onClick={() => setEditing(r)}>
              ✏️
            </button>
            <button className="icon-btn" onClick={() => remove(r.id)}>
              🗑️
            </button>
          </div>
        ))}
      </div>

      {editing && <RankModal rank={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function RankModal({ rank, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: rank?.name || '',
    level: rank?.level ?? 1,
    description: rank?.description || '',
    min_points: rank?.min_points ?? 0,
    icon: rank?.icon || '🌱',
    auto_approve: rank?.auto_approve ?? true,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (rank) {
        await api.put(`/admin/ranks/${rank.id}`, form);
      } else {
        await api.post('/admin/ranks', form);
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
    <Modal title={rank ? 'Edit Rank' : 'New Rank'} onClose={onClose}>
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
        <label>Level (order, lower = earlier)</label>
        <input type="number" value={form.level} onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))} />
      </div>
      <div className="field">
        <label>Minimum Points</label>
        <input type="number" value={form.min_points} onChange={(e) => setForm((f) => ({ ...f, min_points: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input type="checkbox" checked={form.auto_approve} onChange={(e) => setForm((f) => ({ ...f, auto_approve: e.target.checked }))} />
        Auto-approve when a member reaches this many points
      </label>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
