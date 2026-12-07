import { useEffect, useState } from 'react';
import { Video } from 'lucide-react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Subgroup() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ meeting_link: '', meeting_schedule: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/kitc/subgroup')
      .then((d) => {
        setData(d);
        setForm({ meeting_link: d.subgroup?.meeting_link || '', meeting_schedule: d.subgroup?.meeting_schedule || '' });
      })
      .catch((e) => setError(e.message));
  }

  async function saveMeeting(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.put('/kitc/subgroup/meeting', form);
      setSuccess('Meeting details updated.');
      setEditing(false);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  if (!data.subgroup) {
    return (
      <div>
        <div className="page-title">My Subgroup</div>
        <div className="empty-state">You haven't been assigned to a subgroup yet.</div>
      </div>
    );
  }

  const canManage = data.is_my_group_leader || data.is_my_group_assistant;

  return (
    <div>
      <div className="page-title">{data.subgroup.name}</div>
      {data.subgroup.description && <p className="muted" style={{ marginTop: -10 }}>{data.subgroup.description}</p>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="row-between">
          <h3 style={{ margin: 0 }}>
            <Video size={16} style={{ verticalAlign: -3, marginRight: 6 }} />
            Meetings
          </h3>
          {canManage && !editing && (
            <button className="btn btn-sm btn-outline" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>

        {!editing ? (
          <>
            {data.subgroup.meeting_schedule && <p style={{ fontSize: 14, margin: '8px 0 4px' }}>{data.subgroup.meeting_schedule}</p>}
            {data.subgroup.meeting_link ? (
              <a href={data.subgroup.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm" style={{ marginTop: 8 }}>
                Join Google Meet
              </a>
            ) : (
              <div className="empty-state">No meeting link set yet.</div>
            )}
          </>
        ) : (
          <form onSubmit={saveMeeting} style={{ marginTop: 10 }}>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="field">
              <label>Schedule</label>
              <input value={form.meeting_schedule} onChange={(e) => setForm((f) => ({ ...f, meeting_schedule: e.target.value }))} placeholder="e.g. Every Monday, 5:00 PM" />
            </div>
            <div className="field">
              <label>Google Meet Link</label>
              <input value={form.meeting_link} onChange={(e) => setForm((f) => ({ ...f, meeting_link: e.target.value }))} placeholder="https://meet.google.com/..." />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary btn-sm" disabled={busy}>
                Save
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        <div className="list-row">
          <div style={{ flex: 1 }}>
            <div className="muted">Leader</div>
            <div style={{ fontWeight: 600 }}>{data.subgroup.leader_name || '—'}</div>
          </div>
          {data.is_my_group_leader && <span className="badge-pill pill-voted">You</span>}
        </div>
        {data.subgroup.assistant_name && (
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div className="muted">Assistant Leader</div>
              <div style={{ fontWeight: 600 }}>{data.subgroup.assistant_name}</div>
            </div>
            {data.is_my_group_assistant && <span className="badge-pill pill-voted">You</span>}
          </div>
        )}
      </div>

      <div className="section-title">Members ({data.roster.length})</div>
      <div className="card">
        {data.roster.map((m) => (
          <div className="list-row" key={m.user_id}>
            <div className="avatar">{m.photo_path ? <img src={`/uploads/candidates/${m.photo_path}`} alt="" /> : m.full_name[0]}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{m.full_name}</div>
              <div className="muted">{m.member_id}</div>
            </div>
            <div className="muted">{m.total_points} pts</div>
          </div>
        ))}
      </div>
    </div>
  );
}
