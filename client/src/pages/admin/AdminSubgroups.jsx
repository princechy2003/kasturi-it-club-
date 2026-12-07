import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminSubgroups() {
  const [subgroups, setSubgroups] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [rosterFor, setRosterFor] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/subgroups')
      .then((d) => setSubgroups(d.subgroups))
      .catch((e) => setError(e.message));
  }

  if (error && !subgroups) return <div className="alert alert-error">{error}</div>;
  if (!subgroups) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Subgroups
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New Subgroup
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {subgroups.length === 0 ? (
          <div className="empty-state">No subgroups yet.</div>
        ) : (
          subgroups.map((sg) => (
            <div className="list-row" key={sg.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{sg.name}</div>
                <div className="muted">
                  {sg.member_count} members · Leader: {sg.leader_name || '—'}
                </div>
              </div>
              <button className="btn btn-sm btn-secondary" onClick={() => setRosterFor(sg.id)}>
                Roster
              </button>
              <button className="btn btn-sm btn-outline" onClick={() => setEditing(sg)}>
                Edit
              </button>
            </div>
          ))
        )}
      </div>

      {editing && <SubgroupModal subgroup={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
      {rosterFor && <RosterModal subgroupId={rosterFor} onClose={() => setRosterFor(null)} onChanged={load} />}
    </div>
  );
}

function SubgroupModal({ subgroup, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: subgroup?.name || '',
    description: subgroup?.description || '',
    meeting_link: subgroup?.meeting_link || '',
    meeting_schedule: subgroup?.meeting_schedule || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (subgroup) {
        await api.put(`/admin/subgroups/${subgroup.id}`, form);
      } else {
        await api.post('/admin/subgroups', form);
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
    <Modal title={subgroup ? 'Edit Subgroup' : 'New Subgroup'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <div className="field">
        <label>Meeting Schedule</label>
        <input value={form.meeting_schedule} onChange={(e) => setForm((f) => ({ ...f, meeting_schedule: e.target.value }))} placeholder="e.g. Every Monday, 5:00 PM" />
      </div>
      <div className="field">
        <label>Google Meet Link</label>
        <input value={form.meeting_link} onChange={(e) => setForm((f) => ({ ...f, meeting_link: e.target.value }))} placeholder="https://meet.google.com/..." />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}

function RosterModal({ subgroupId, onClose, onChanged }) {
  const [roster, setRoster] = useState(null);
  const [allMembers, setAllMembers] = useState([]);
  const [addingId, setAddingId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
    api.get('/officer/directory').then((d) => setAllMembers(d.members));
  }, [subgroupId]);

  function load() {
    api.get(`/admin/subgroups/${subgroupId}/members`).then((d) => setRoster(d.members));
  }

  async function addMember() {
    if (!addingId) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/subgroups/${subgroupId}/members`, { user_id: Number(addingId) });
      setAddingId('');
      load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId) {
    setBusy(true);
    try {
      await api.del(`/admin/subgroups/${subgroupId}/members/${userId}`);
      load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!roster) return <Modal title="Roster" onClose={onClose}><Loading /></Modal>;

  const rosterIds = new Set(roster.map((r) => r.user_id));
  const available = allMembers.filter((m) => !rosterIds.has(m.id));

  return (
    <Modal title="Subgroup Roster" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      {roster.map((m) => (
        <div className="list-row" key={m.user_id}>
          <div style={{ flex: 1 }}>{m.full_name}</div>
          <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => removeMember(m.user_id)}>
            Remove
          </button>
        </div>
      ))}
      {roster.length === 0 && <div className="empty-state">No members yet.</div>}

      <div className="field" style={{ marginTop: 14 }}>
        <label>Add Member</label>
        <select value={addingId} onChange={(e) => setAddingId(e.target.value)}>
          <option value="">Select…</option>
          {available.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
      </div>
      <button className="btn btn-primary btn-block" disabled={busy || !addingId} onClick={addMember}>
        Add
      </button>
    </Modal>
  );
}
