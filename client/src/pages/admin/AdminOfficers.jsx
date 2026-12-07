import { useEffect, useState } from 'react';
import { Crown, UserPlus } from 'lucide-react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

const ROLE_LABELS = {
  president: 'President',
  vice_president: 'Vice President',
  treasurer: 'Treasurer',
  secretary: 'General Secretary',
  public_relations_head: 'Public Relations Head',
};

export default function AdminOfficers() {
  const [data, setData] = useState(null);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [addingCoLeaderFor, setAddingCoLeaderFor] = useState(null);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    load();
    api.get('/officer/directory').then((d) => setMembers(d.members));
  }, []);

  function load() {
    api
      .get('/admin/officers')
      .then(setData)
      .catch((e) => setError(e.message));
  }

  async function setHolder(role, userId) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.put(`/admin/officers/${role}`, { user_id: userId || null });
      setSuccess(`${ROLE_LABELS[role]} updated.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(role, id) {
    if (!window.confirm('Revoke this co-leader delegation?')) return;
    try {
      await api.del(`/admin/officers/${role}/delegations/${id}`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Crown size={22} /> Officers & Executive System
      </div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        Each position is held by one member. Co-leaders get the same system access as the officer they support, up to{' '}
        {data.max_co_leaders} per position (configurable in Club Settings) — instead of a hard-coded "Co-Leader 1/2" role.
      </p>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {data.officers.map((o) => (
        <div className="card" key={o.role}>
          <h3>{ROLE_LABELS[o.role]}</h3>
          <div className="field">
            <label>Holder</label>
            <select
              value={o.holder?.user_id || ''}
              disabled={busy}
              onChange={(e) => setHolder(o.role, e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— Vacant —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.member_id})
                </option>
              ))}
            </select>
          </div>

          {o.co_leader_eligible && (
            <div className="field" style={{ marginBottom: 0 }}>
              <label>
                <UserPlus size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
                Co-Leaders ({o.co_leaders.length}/{data.max_co_leaders})
              </label>
              {o.co_leaders.length === 0 && <div className="muted" style={{ marginBottom: 8 }}>None yet.</div>}
              {o.co_leaders.map((c) => (
                <div className="list-row" key={c.id}>
                  <div>
                    {c.full_name}
                    {c.status === 'pending' && <span className="badge-pill pill-pending" style={{ marginLeft: 6 }}>Pending Approval</span>}
                    {c.module && <div className="muted" style={{ fontSize: 12 }}>Scoped to: {c.module}</div>}
                  </div>
                  <button className="icon-btn" onClick={() => revoke(o.role, c.id)}>🗑️</button>
                </div>
              ))}
              <button
                className="btn btn-sm btn-outline"
                style={{ marginTop: 8 }}
                disabled={o.co_leaders.length >= data.max_co_leaders}
                onClick={() => setAddingCoLeaderFor(o.role)}
              >
                + Add Co-Leader
              </button>
              <div className="field-hint">Full access to the {ROLE_LABELS[o.role]}'s tools; work can be delegated to them.</div>
            </div>
          )}

          {o.role === 'president' && (
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Acting President</label>
              {o.co_leaders.length === 0 ? (
                <div className="muted" style={{ marginBottom: 8 }}>No one currently has temporary Acting President authority.</div>
              ) : (
                o.co_leaders.map((c) => (
                  <div className="list-row" key={c.id}>
                    <div>
                      {c.full_name}
                      <div className="muted" style={{ fontSize: 12 }}>
                        {c.start_date} &rarr; {c.end_date}
                      </div>
                    </div>
                    <button className="icon-btn" onClick={() => revoke(o.role, c.id)}>🗑️</button>
                  </div>
                ))
              )}
              <button className="btn btn-sm btn-outline" style={{ marginTop: 8 }} onClick={() => setActing(true)}>
                + Grant Temporary Acting President
              </button>
              <div className="field-hint">
                Time-boxed, fully audited — normally used to hand the VP presidential authority while the President is
                unavailable.
              </div>
            </div>
          )}
        </div>
      ))}

      {addingCoLeaderFor && (
        <AddCoLeaderModal
          role={addingCoLeaderFor}
          roleLabel={ROLE_LABELS[addingCoLeaderFor]}
          members={members}
          onClose={() => setAddingCoLeaderFor(null)}
          onAdded={() => {
            setAddingCoLeaderFor(null);
            load();
          }}
        />
      )}
      {acting && (
        <ActingPresidentModal
          members={members}
          onClose={() => setActing(false)}
          onAdded={() => {
            setActing(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function AddCoLeaderModal({ role, roleLabel, members, onClose, onAdded }) {
  const [userId, setUserId] = useState('');
  const [scopeNote, setScopeNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!userId) return setError('Choose a member.');
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/officers/${role}/delegations`, { user_id: Number(userId), scope_note: scopeNote || undefined });
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Add Co-Leader — ${roleLabel}`} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Member</label>
        <select value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">— Select —</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name} ({m.member_id})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Note (optional)</label>
        <input value={scopeNote} onChange={(e) => setScopeNote(e.target.value)} placeholder="e.g. Handles event coordination" />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Adding…' : 'Add Co-Leader'}
      </button>
    </Modal>
  );
}

function ActingPresidentModal({ members, onClose, onAdded }) {
  const [form, setForm] = useState({ user_id: '', start_date: '', end_date: '', scope_note: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!form.user_id || !form.start_date || !form.end_date) return setError('Member, start date, and end date are all required.');
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/officers/president/acting', { ...form, user_id: Number(form.user_id) });
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Grant Temporary Acting President" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Member (usually the Vice President)</label>
        <select value={form.user_id} onChange={(e) => setForm((f) => ({ ...f, user_id: e.target.value }))}>
          <option value="">— Select —</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name} ({m.member_id})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Start Date</label>
        <input type="date" value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} />
      </div>
      <div className="field">
        <label>End Date</label>
        <input type="date" value={form.end_date} onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))} />
      </div>
      <div className="field">
        <label>Reason (optional)</label>
        <input value={form.scope_note} onChange={(e) => setForm((f) => ({ ...f, scope_note: e.target.value }))} placeholder="e.g. President on leave" />
      </div>
      <p className="muted" style={{ fontSize: 12 }}>
        This grants full President-level access for the exact date range above, and is logged to the audit trail.
      </p>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Granting…' : 'Grant Acting President'}
      </button>
    </Modal>
  );
}
