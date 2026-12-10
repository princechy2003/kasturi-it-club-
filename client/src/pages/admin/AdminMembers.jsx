import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';
import { roleLabel } from '../../utils/roleLabels.js';

const STATUS_OPTIONS = ['pending', 'active', 'inactive', 'alumni'];

const ALL_ROLES = [
  'member',
  'officer',
  'teacher',
  'principal',
  'group_leader',
  'president',
  'vice_president',
  'co_vice_president',
  'secretary',
  'co_secretary',
  'treasurer',
  'co_treasurer',
  'public_relations_head',
  'co_public_relations_head',
  'admin',
];

export default function AdminMembers() {
  const [params, setParams] = useSearchParams();
  const [members, setMembers] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') || '');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, [status]);

  function load() {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (search) qs.set('search', search);
    api
      .get(`/admin/members?${qs.toString()}`)
      .then((d) => setMembers(d.members))
      .catch((e) => setError(e.message));
  }

  function onSearchSubmit(e) {
    e.preventDefault();
    load();
  }

  async function quickApprove(id) {
    setBusy(true);
    try {
      await api.put(`/admin/members/${id}/status`, { status: 'active' });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !members) return <div className="alert alert-error">{error}</div>;
  if (!members) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Members
        </div>
        <form onSubmit={onSearchSubmit} style={{ display: 'flex', gap: 8 }}>
          <input placeholder="Search name/ID/email…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }} />
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setParams(e.target.value ? { status: e.target.value } : {});
            }}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button className="btn btn-sm btn-primary">Search</button>
        </form>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>ID</th>
                <th>Status</th>
                <th>Reg. Fee</th>
                <th>Roles</th>
                <th>Points</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{m.full_name}</div>
                    <div className="muted">{m.email || m.username}</div>
                  </td>
                  <td>{m.member_id}</td>
                  <td>
                    {m.registration_fee_status ? (
                      <span
                        className={
                          'badge-pill ' +
                          (m.registration_fee_status === 'paid'
                            ? 'pill-voted'
                            : m.registration_fee_status === 'waived'
                            ? 'pill-closed'
                            : 'pill-pending')
                        }
                      >
                        {m.registration_fee_status}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span className={'badge-pill ' + (m.status === 'active' ? 'pill-voted' : m.status === 'pending' ? 'pill-pending' : 'pill-closed')}>
                      {m.status}
                    </span>
                  </td>
                  <td>{m.roles.map(roleLabel).join(', ') || '—'}</td>
                  <td>{m.total_points}</td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    {m.status === 'pending' && (
                      <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => quickApprove(m.id)}>
                        Approve
                      </button>
                    )}
                    <button className="btn btn-sm btn-outline" onClick={() => setEditing(m.id)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {members.length === 0 && <div className="empty-state">No members found.</div>}
        </div>
      </div>

      {editing && <MemberEditModal id={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function MemberEditModal({ id, onClose, onSaved }) {
  const [member, setMember] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState([]);
  const [status, setStatus] = useState('');
  const [subgroups, setSubgroups] = useState([]);
  const [profile, setProfile] = useState({});
  const [resetMessage, setResetMessage] = useState('');

  useEffect(() => {
    api.get(`/admin/members/${id}`).then((d) => {
      setMember(d.member);
      setRoles(d.member.roles.map((r) => r.name));
      setStatus(d.member.status);
      setProfile({
        full_name: d.member.full_name,
        email: d.member.email || '',
        phone: d.member.phone || '',
        academic_level: d.member.academic_level || '',
        semester: d.member.semester || '',
        section: d.member.section || '',
        primary_interest: d.member.primary_interest || '',
        assigned_track: d.member.assigned_track || '',
        subgroup_id: d.member.subgroup_id || '',
      });
    });
    api.get('/admin/subgroups').then((d) => setSubgroups(d.subgroups));
  }, [id]);

  function toggleRole(role) {
    setRoles((r) => (r.includes(role) ? r.filter((x) => x !== role) : [...r, role]));
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.put(`/admin/members/${id}/profile`, profile);
      await api.put(`/admin/members/${id}/status`, { status });
      await api.put(`/admin/members/${id}/roles`, { roles });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setBusy(true);
    setError('');
    setResetMessage('');
    try {
      const res = await api.post(`/admin/members/${id}/reset-password`, {});
      setResetMessage(res.reset_url ? `${res.message} Link: ${res.reset_url}` : res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!member) return <Modal title="Loading…" onClose={onClose}><Loading /></Modal>;

  return (
    <Modal title={member.full_name} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      {resetMessage && <div className="alert alert-success" style={{ wordBreak: 'break-all' }}>{resetMessage}</div>}

      <div className="field">
        <label>Status</label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label>Full Name</label>
        <input value={profile.full_name} onChange={(e) => setProfile((p) => ({ ...p, full_name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Email</label>
        <input value={profile.email} onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))} />
      </div>
      <div className="field">
        <label>Phone</label>
        <input value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} />
      </div>
      <div className="field">
        <label>Subgroup</label>
        <select value={profile.subgroup_id} onChange={(e) => setProfile((p) => ({ ...p, subgroup_id: e.target.value }))}>
          <option value="">None</option>
          {subgroups.map((sg) => (
            <option key={sg.id} value={sg.id}>
              {sg.name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label>Roles</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ALL_ROLES.map((r) => (
            <label
              key={r}
              className="badge-pill"
              style={{
                cursor: 'pointer',
                background: roles.includes(r) ? 'var(--teal-600)' : '#eee',
                color: roles.includes(r) ? '#fff' : '#333',
              }}
            >
              <input type="checkbox" checked={roles.includes(r)} onChange={() => toggleRole(r)} style={{ display: 'none' }} />
              {roleLabel(r)}
            </label>
          ))}
        </div>
      </div>

      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Saving…' : 'Save Changes'}
      </button>
      <button className="btn btn-outline btn-block" style={{ marginTop: 8 }} disabled={busy} onClick={resetPassword}>
        Send Password Reset
      </button>
    </Modal>
  );
}
