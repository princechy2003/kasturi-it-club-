import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';

export default function AdminPoints() {
  const [transactions, setTransactions] = useState(null);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ user_id: '', points: '', category: '', reason: '' });

  useEffect(() => {
    load();
    api.get('/officer/directory').then((d) => setMembers(d.members));
  }, []);

  function load() {
    api
      .get('/admin/points')
      .then((d) => setTransactions(d.transactions))
      .catch((e) => setError(e.message));
  }

  async function award(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post('/admin/points/award', { ...form, user_id: Number(form.user_id), points: Number(form.points) });
      setSuccess('Points awarded.');
      setForm({ user_id: '', points: '', category: '', reason: '' });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function voidTx(id) {
    if (!confirm('Void this transaction?')) return;
    await api.post(`/admin/points/${id}/void`, {});
    load();
  }

  if (!transactions) return <Loading />;

  return (
    <div>
      <div className="page-title">Points</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <h3>Award Points</h3>
        <form onSubmit={award}>
          <div className="field">
            <label>Member</label>
            <select value={form.user_id} onChange={(e) => setForm((f) => ({ ...f, user_id: e.target.value }))} required>
              <option value="">Select…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.member_id})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Points (negative to deduct)</label>
            <input type="number" value={form.points} onChange={(e) => setForm((f) => ({ ...f, points: e.target.value }))} required />
          </div>
          <div className="field">
            <label>Category</label>
            <input value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} placeholder="e.g. Event Participation" required />
          </div>
          <div className="field">
            <label>Reason</label>
            <input value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} required />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            Award Points
          </button>
        </form>
      </div>

      <div className="section-title">Recent Transactions</div>
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Points</th>
                <th>Category</th>
                <th>Reason</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t.id}>
                  <td>{t.full_name}</td>
                  <td style={{ color: Number(t.points) >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                    {Number(t.points) >= 0 ? '+' : ''}
                    {t.points}
                  </td>
                  <td>{t.category}</td>
                  <td>{t.reason}</td>
                  <td>
                    <span className={'badge-pill ' + (t.status === 'valid' ? 'pill-voted' : 'pill-closed')}>{t.status}</span>
                  </td>
                  <td>
                    {t.status === 'valid' && (
                      <button className="btn btn-sm btn-danger" onClick={() => voidTx(t.id)}>
                        Void
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
