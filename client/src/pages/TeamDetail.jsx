import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';

const ROLE_LABEL = { leader: 'Leader', assistant_leader: 'Assistant Leader', member: 'Member' };

export default function TeamDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [addingMember, setAddingMember] = useState(false);
  const [addingTask, setAddingTask] = useState(false);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function load() {
    api.get(`/teams/${id}`).then(setData).catch((e) => setError(e.message));
    api.get(`/teams/${id}/tasks`).then((d) => setTasks(d.tasks)).catch(() => {});
  }

  async function removeMember(userId) {
    if (!window.confirm('Remove this person from the team?')) return;
    try {
      await api.del(`/teams/${id}/members/${userId}`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function changeRole(userId, role) {
    try {
      await api.put(`/teams/${id}/members/${userId}`, { team_role: role });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const { team, member_count, tasks: taskStats, upcoming_events, days_remaining, roster, can_manage } = data;

  return (
    <div>
      <div className="page-title">{team.name}</div>
      {team.description && <p className="muted" style={{ marginTop: -8 }}>{team.description}</p>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="tab-bar">
        {['overview', 'roster', 'tasks'].map((t) => (
          <button key={t} className={'tab-btn ' + (tab === t ? 'active' : '')} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="card">
          <div className="stat-row" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12 }}>
            <div className="stat-card"><div className="stat-value">{member_count}</div><div className="muted">Members</div></div>
            <div className="stat-card">
              <div className="stat-value">{taskStats.completion_pct != null ? `${taskStats.completion_pct}%` : '—'}</div>
              <div className="muted">Tasks Complete</div>
            </div>
            {days_remaining != null && (
              <div className="stat-card">
                <div className="stat-value">{days_remaining >= 0 ? days_remaining : 'Ended'}</div>
                <div className="muted">{days_remaining >= 0 ? 'Days Left' : ''}</div>
              </div>
            )}
          </div>
          <p className="muted">
            {taskStats.total} task{taskStats.total === 1 ? '' : 's'} total — {taskStats.completed} completed,{' '}
            {taskStats.in_progress} in progress, {taskStats.pending} pending.
          </p>
          {team.start_date && (
            <p className="muted">
              {team.start_date} &rarr; {team.end_date || 'ongoing'}
            </p>
          )}
          {upcoming_events.length > 0 && (
            <>
              <div className="section-title">Upcoming Events</div>
              {upcoming_events.map((e) => (
                <div className="list-row" key={e.id}>
                  <div>{e.title}</div>
                  <div className="muted">{new Date(e.starts_at).toLocaleString()}</div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'roster' && (
        <div className="card">
          {can_manage && (
            <button className="btn btn-sm btn-outline" style={{ marginBottom: 12 }} onClick={() => setAddingMember(true)}>
              + Add Member
            </button>
          )}
          {roster.map((m) => (
            <div className="list-row" key={m.user_id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{m.full_name}</div>
                <div className="muted">{ROLE_LABEL[m.team_role]}</div>
              </div>
              {can_manage && (
                <div style={{ display: 'flex', gap: 6 }}>
                  {m.team_role !== 'leader' && (
                    <button className="btn btn-sm btn-outline" onClick={() => changeRole(m.user_id, 'leader')}>
                      Make Leader
                    </button>
                  )}
                  {m.team_role === 'member' && (
                    <button className="btn btn-sm btn-outline" onClick={() => changeRole(m.user_id, 'assistant_leader')}>
                      Make Assistant
                    </button>
                  )}
                  <button className="icon-btn" onClick={() => removeMember(m.user_id)}>🗑️</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="card">
          {can_manage && (
            <button className="btn btn-sm btn-outline" style={{ marginBottom: 12 }} onClick={() => setAddingTask(true)}>
              + Assign Task
            </button>
          )}
          {!tasks ? (
            <Loading />
          ) : tasks.length === 0 ? (
            <div className="empty-state">No tasks yet for this team.</div>
          ) : (
            tasks.map((t) => (
              <div className="list-row" key={t.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t.title}</div>
                  <div className="muted">
                    {t.assignee_name} · {t.due_date || 'no due date'}
                  </div>
                </div>
                <span className="badge-pill pill-pending">{t.status.replace('_', ' ')}</span>
              </div>
            ))
          )}
        </div>
      )}

      {addingMember && (
        <AddMemberModal
          teamId={id}
          onClose={() => setAddingMember(false)}
          onAdded={() => {
            setAddingMember(false);
            load();
          }}
        />
      )}
      {addingTask && (
        <AssignTaskModal
          teamId={id}
          roster={roster}
          onClose={() => setAddingTask(false)}
          onAdded={() => {
            setAddingTask(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function AddMemberModal({ teamId, onClose, onAdded }) {
  const [candidates, setCandidates] = useState(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/teams/${teamId}/directory`).then((d) => setCandidates(d.members)).catch((e) => setError(e.message));
  }, [teamId]);

  const filtered = (candidates || []).filter((m) => m.full_name.toLowerCase().includes(q.toLowerCase())).slice(0, 30);

  async function add(userId) {
    setBusy(true);
    setError('');
    try {
      await api.post(`/teams/${teamId}/members`, { user_id: userId });
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Add Member" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <input placeholder="Search members…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </div>
      {!candidates ? (
        <Loading />
      ) : (
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          {filtered.map((m) => (
            <div className="list-row" key={m.id}>
              <div>{m.full_name} <span className="muted">({m.member_id})</span></div>
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => add(m.id)}>
                Add
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function AssignTaskModal({ teamId, roster, onClose, onAdded }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    assigned_to: roster[0]?.user_id || '',
    priority: 'medium',
    due_date: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/teams/${teamId}/tasks`, form);
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Assign Task" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </div>
      <div className="field">
        <label>Assign To</label>
        <select value={form.assigned_to} onChange={(e) => setForm((f) => ({ ...f, assigned_to: e.target.value }))}>
          {roster.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {m.full_name}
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
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Assigning…' : 'Assign Task'}
      </button>
    </Modal>
  );
}
