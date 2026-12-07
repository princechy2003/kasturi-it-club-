import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

const STATUS_PILL = { active: 'pill-open', grace: 'pill-pending', lapsed: 'pill-lapsed' };

export default function AdminMembership() {
  const [data, setData] = useState(null);
  const [types, setTypes] = useState(null);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [editingType, setEditingType] = useState(null);
  const [renewing, setRenewing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    load();
    api.get('/admin/membership/types').then((d) => setTypes(d.types));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  function load() {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (q) params.set('q', q);
    api
      .get(`/admin/membership?${params.toString()}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }

  function onSearch(e) {
    e.preventDefault();
    load();
  }

  async function recalculate() {
    setBusy(true);
    setNotice('');
    try {
      const res = await api.post('/admin/membership/recalculate', {});
      setNotice(`Checked ${res.checked} member(s), updated ${res.changed}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data || !types) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>Membership</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={recalculate}>
            {busy ? 'Recalculating…' : 'Recalculate Statuses'}
          </button>
          <button className="btn btn-sm btn-primary" onClick={() => setEditingType('new')}>
            + Membership Type
          </button>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="stat-row" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[
          ['', 'All'],
          ['active', 'Active'],
          ['grace', 'Grace'],
          ['lapsed', 'Lapsed'],
        ].map(([val, label]) => (
          <button
            key={val}
            className={'btn btn-sm ' + (statusFilter === val ? 'btn-primary' : 'btn-outline')}
            onClick={() => setStatusFilter(val)}
          >
            {label}
            {val && data.counts && ` (${data.counts[val + '_count'] || 0})`}
          </button>
        ))}
      </div>

      <form onSubmit={onSearch} className="card" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input placeholder="Search by name or member ID" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="btn btn-primary" type="submit">Search</button>
      </form>

      <div className="section-title">Membership Types</div>
      <div className="card">
        {types.map((t) => (
          <div className="list-row" key={t.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {t.name} {t.is_default ? <span className="badge-pill pill-voted">Default</span> : null}
                {t.status === 'inactive' && <span className="badge-pill pill-closed">Inactive</span>}
              </div>
              <div className="muted">
                {t.cadence} · {t.duration_days}d · {t.grace_period_days}d grace
                {t.renewal_fee_amount != null ? ` · ₹${Number(t.renewal_fee_amount).toFixed(2)} renewal fee` : ' · free renewal'}
              </div>
            </div>
            <button className="icon-btn" onClick={() => setEditingType(t)}>✏️</button>
          </div>
        ))}
      </div>

      <div className="section-title">Members</div>
      <div className="card">
        {data.members.length === 0 ? (
          <div className="empty-state">No members match this filter.</div>
        ) : (
          data.members.map((m) => (
            <div className="list-row" key={m.user_id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {m.full_name} <span className="muted">({m.member_id})</span>
                </div>
                <div className="muted">
                  {m.type_name || 'No membership type'}
                  {m.membership_expiry_date ? ` · expires ${m.membership_expiry_date}` : ''}
                </div>
              </div>
              <span className={'badge-pill ' + (STATUS_PILL[m.membership_status] || 'pill-pending')}>
                {m.membership_status}
              </span>
              <button className="btn btn-sm btn-outline" onClick={() => setRenewing(m)}>
                Renew
              </button>
            </div>
          ))
        )}
      </div>

      {editingType && (
        <MembershipTypeModal
          type={editingType === 'new' ? null : editingType}
          onClose={() => setEditingType(null)}
          onSaved={() => api.get('/admin/membership/types').then((d) => setTypes(d.types))}
        />
      )}
      {renewing && <RenewModal member={renewing} types={types} onClose={() => setRenewing(null)} onSaved={load} />}
    </div>
  );
}

function MembershipTypeModal({ type, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: type?.name || '',
    description: type?.description || '',
    cadence: type?.cadence || 'annual',
    duration_days: type?.duration_days ?? 365,
    grace_period_days: type?.grace_period_days ?? 14,
    renewal_fee_amount: type?.renewal_fee_amount ?? '',
    is_default: type?.is_default ? true : false,
    status: type?.status || 'active',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (type) await api.put(`/admin/membership/types/${type.id}`, form);
      else await api.post('/admin/membership/types', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={type ? 'Edit Membership Type' : 'New Membership Type'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Cadence</label>
        <select value={form.cadence} onChange={(e) => setForm((f) => ({ ...f, cadence: e.target.value }))}>
          <option value="annual">Annual</option>
          <option value="semester">Semester</option>
          <option value="custom">Custom</option>
        </select>
      </div>
      <div className="field">
        <label>Duration (days)</label>
        <input type="number" value={form.duration_days} onChange={(e) => setForm((f) => ({ ...f, duration_days: e.target.value }))} />
      </div>
      <div className="field">
        <label>Grace Period (days)</label>
        <input
          type="number"
          value={form.grace_period_days}
          onChange={(e) => setForm((f) => ({ ...f, grace_period_days: e.target.value }))}
        />
      </div>
      <div className="field">
        <label>Renewal Fee (leave blank for free)</label>
        <input
          type="number"
          step="0.01"
          value={form.renewal_fee_amount}
          onChange={(e) => setForm((f) => ({ ...f, renewal_fee_amount: e.target.value }))}
        />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input type="checkbox" checked={form.is_default} onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))} />
        Default type for newly activated members
      </label>
      {type && (
        <div className="field">
          <label>Status</label>
          <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      )}
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </Modal>
  );
}

function RenewModal({ member, types, onClose, onSaved }) {
  const [membershipTypeId, setMembershipTypeId] = useState(
    member.membership_type_id || types.find((t) => t.is_default)?.id || ''
  );
  const [feeStatus, setFeeStatus] = useState('pending');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function renew() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/membership/${member.user_id}/renew`, {
        membership_type_id: membershipTypeId,
        fee_status: feeStatus,
        note,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Renew — ${member.full_name}`} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Membership Type</label>
        <select value={membershipTypeId} onChange={(e) => setMembershipTypeId(e.target.value)}>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Renewal Fee Status</label>
        <select value={feeStatus} onChange={(e) => setFeeStatus(e.target.value)}>
          <option value="pending">Pending — record as owed</option>
          <option value="paid">Paid now</option>
          <option value="waived">Waived</option>
        </select>
      </div>
      <div className="field">
        <label>Note (optional)</label>
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="muted" style={{ fontSize: 12 }}>
        The new period starts from today, or from their current expiry date if it hasn't passed yet — renewing early never loses time.
      </p>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={renew}>
        {busy ? 'Processing…' : 'Process Renewal'}
      </button>
    </Modal>
  );
}
