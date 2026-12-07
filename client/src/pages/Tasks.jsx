import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

const STATUS_OPTIONS = ['pending', 'in_progress', 'completed', 'cancelled'];

export default function Tasks() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', assigned_to: '', priority: 'medium', due_date: '' });

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/tasks')
      .then(setData)
      .catch((e) => setError(e.message));
  }

  async function updateStatus(id, status) {
    setBusy(true);
    setError('');
    try {
      await api.put(`/tasks/${id}/status`, { status });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function assign(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/tasks', { ...form, assigned_to: Number(form.assigned_to) });
      setForm({ title: '', description: '', assigned_to: '', priority: 'medium', due_date: '' });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">Tasks</div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="section-title">Assigned to Me</div>
      <div className="card">
        {data.my_tasks.length === 0 ? (
          <div className="empty-state">No tasks assigned to you.</div>
        ) : (
          data.my_tasks.map((t) => (
            <div className="list-row" key={t.id} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{t.title}</div>
                {t.description && <div className="muted">{t.description}</div>}
                <div className="muted" style={{ marginTop: 2 }}>
                  {t.assigned_by_name ? `From ${t.assigned_by_name}` : ''}
                  {t.due_date ? ` · Due ${new Date(t.due_date).toLocaleDateString()}` : ''}
                </div>
              </div>
              <select
                value={t.status}
                disabled={busy || t.status === 'cancelled'}
                onChange={(e) => updateStatus(t.id, e.target.value)}
                style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 12.5 }}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          ))
        )}
      </div>

      {data.can_assign && (
        <>
          <div className="section-title">Assign a Task</div>
          <div className="card">
            <form onSubmit={assign}>
              <div className="field">
                <label>Title</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required />
              </div>
              <div className="field">
                <label>Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="field">
                <label>Assign To</label>
                <select value={form.assigned_to} onChange={(e) => setForm((f) => ({ ...f, assigned_to: e.target.value }))} required>
                  <option value="">Select a member…</option>
                  {data.assignable_members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name} ({m.member_id})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Priority</label>
                <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="field">
                <label>Due Date</label>
                <input type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))} />
              </div>
              <button className="btn btn-primary btn-block" disabled={busy}>
                Assign Task
              </button>
            </form>
          </div>

          <div className="section-title">Tasks I Assigned</div>
          <div className="card">
            {data.assigned_by_me.length === 0 ? (
              <div className="empty-state">You haven't assigned any tasks yet.</div>
            ) : (
              data.assigned_by_me.map((t) => (
                <div className="list-row" key={t.id}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{t.title}</div>
                    <div className="muted">To {t.assignee_name}</div>
                  </div>
                  <span className={'badge-pill ' + (t.status === 'completed' ? 'pill-voted' : 'pill-pending')}>
                    {t.status.replace('_', ' ')}
                  </span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
