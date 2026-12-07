import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminFees() {
  const [feeTypes, setFeeTypes] = useState(null);
  const [records, setRecords] = useState(null);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [typeModal, setTypeModal] = useState(null);
  const [recordModal, setRecordModal] = useState(false);

  useEffect(() => {
    load();
    api.get('/officer/directory').then((d) => setMembers(d.members));
  }, []);

  function load() {
    api.get('/admin/fees/types').then((d) => setFeeTypes(d.fee_types)).catch((e) => setError(e.message));
    api.get('/admin/fees/records').then((d) => setRecords(d.records));
  }

  async function updateRecordStatus(id, status) {
    await api.put(`/admin/fees/records/${id}`, { status });
    load();
  }

  if (error && !feeTypes) return <div className="alert alert-error">{error}</div>;
  if (!feeTypes || !records) return <Loading />;

  return (
    <div>
      <div className="page-title">Fees</div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="admin-toolbar">
        <div className="section-title" style={{ margin: 0 }}>
          Fee Types
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setTypeModal('new')}>
          + New Type
        </button>
      </div>
      <div className="card">
        {feeTypes.length === 0 ? (
          <div className="empty-state">No fee types yet.</div>
        ) : (
          feeTypes.map((ft) => (
            <div className="list-row" key={ft.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{ft.name}</div>
                <div className="muted">Default: Rs {ft.default_amount || '—'}</div>
              </div>
              <button className="icon-btn" onClick={() => setTypeModal(ft)}>
                ✏️
              </button>
            </div>
          ))
        )}
      </div>

      <div className="admin-toolbar">
        <div className="section-title" style={{ margin: 0 }}>
          Records
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setRecordModal(true)}>
          + Record Fee
        </button>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  <td>{r.full_name}</td>
                  <td>{r.fee_type_name}</td>
                  <td>Rs {r.amount}</td>
                  <td>
                    <span className={'badge-pill ' + (r.status === 'paid' ? 'pill-voted' : r.status === 'waived' ? 'pill-closed' : 'pill-pending')}>
                      {r.status}
                    </span>
                  </td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {r.status !== 'paid' && (
                      <button className="btn btn-sm btn-primary" onClick={() => updateRecordStatus(r.id, 'paid')}>
                        Mark Paid
                      </button>
                    )}
                    {r.status !== 'waived' && (
                      <button className="btn btn-sm btn-outline" onClick={() => updateRecordStatus(r.id, 'waived')}>
                        Waive
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {records.length === 0 && <div className="empty-state">No fee records yet.</div>}
        </div>
      </div>

      {typeModal && <FeeTypeModal feeType={typeModal === 'new' ? null : typeModal} onClose={() => setTypeModal(null)} onSaved={load} />}
      {recordModal && <RecordFeeModal members={members} feeTypes={feeTypes} onClose={() => setRecordModal(false)} onSaved={load} />}
    </div>
  );
}

function FeeTypeModal({ feeType, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: feeType?.name || '',
    description: feeType?.description || '',
    default_amount: feeType?.default_amount || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (feeType) {
        await api.put(`/admin/fees/types/${feeType.id}`, form);
      } else {
        await api.post('/admin/fees/types', form);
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
    <Modal title={feeType ? 'Edit Fee Type' : 'New Fee Type'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Default Amount (Rs)</label>
        <input type="number" value={form.default_amount} onChange={(e) => setForm((f) => ({ ...f, default_amount: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}

function RecordFeeModal({ members, feeTypes, onClose, onSaved }) {
  const [form, setForm] = useState({ user_id: '', fee_type_id: '', amount: '', status: 'pending', due_date: '', note: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/fees/records', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Record a Fee" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Member</label>
        <select value={form.user_id} onChange={(e) => setForm((f) => ({ ...f, user_id: e.target.value }))}>
          <option value="">Select…</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Fee Type</label>
        <select
          value={form.fee_type_id}
          onChange={(e) => {
            const ft = feeTypes.find((f) => f.id === Number(e.target.value));
            setForm((f) => ({ ...f, fee_type_id: e.target.value, amount: ft?.default_amount || f.amount }));
          }}
        >
          <option value="">Select…</option>
          {feeTypes.map((ft) => (
            <option key={ft.id} value={ft.id}>
              {ft.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Amount (Rs)</label>
        <input type="number" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
      </div>
      <div className="field">
        <label>Status</label>
        <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="waived">Waived</option>
        </select>
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
