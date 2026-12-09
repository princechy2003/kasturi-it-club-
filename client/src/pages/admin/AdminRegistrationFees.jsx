import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins } from 'lucide-react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function AdminRegistrationFees() {
  const { member } = useAuth();
  const isTreasurer = member.roles.includes('admin') || member.roles.includes('treasurer');
  const [records, setRecords] = useState(null);
  const [feeType, setFeeType] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/officer/registration-fees')
      .then((d) => {
        setRecords(d.records);
        setFeeType(d.fee_type);
      })
      .catch((e) => setError(e.message));
  }

  async function collect(id) {
    setBusy(id);
    setError('');
    try {
      await api.post(`/officer/registration-fees/${id}/collect`, {});
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function accept(id) {
    setBusy(id);
    setError('');
    try {
      await api.post(`/officer/registration-fees/${id}/accept`, {});
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (error && !records) return <div className="alert alert-error">{error}</div>;
  if (!records) return <Loading />;

  return (
    <div>
      <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Coins size={22} /> Registration Fees
      </div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        Every new member owes a registration fee. Whoever collects the cash marks it <strong>Collected</strong>; the Treasurer then{' '}
        <strong>Accepts</strong> it, which activates the member automatically.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      {feeType && (feeType.default_amount === null || Number(feeType.default_amount) === 0) && (
        <div className="alert alert-warn" style={{ marginBottom: 16 }}>
          The registration fee amount is not set, so new members owe Rs 0. Set it in{' '}
          <Link to="/admin/fees">Admin → Fees → Fee Types</Link>.
        </div>
      )}

      <div className="card">
        {records.length === 0 ? (
          <div className="empty-state">No registration fees on file.</div>
        ) : (
          records.map((r) => (
            <div className="list-row" key={r.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{r.full_name}</div>
                <div className="muted">
                  {r.member_id} · Rs {r.amount}
                  {r.recruited_by ? ` · Recruited by ${r.recruited_by}` : ''}
                  {r.collected_by_name ? ` · Held by ${r.collected_by_name}` : ''}
                  {r.accepted_by_name ? ` · Accepted by ${r.accepted_by_name}` : ''}
                </div>
              </div>
              <span
                className={
                  'badge-pill ' +
                  (r.status === 'paid' ? 'pill-voted' : r.status === 'collected' ? 'pill-pending' : r.status === 'waived' ? 'pill-closed' : 'pill-pending')
                }
              >
                {r.status}
              </span>
              {r.status === 'pending' && (
                <button className="btn btn-sm btn-primary" disabled={busy === r.id} onClick={() => collect(r.id)}>
                  Mark Collected
                </button>
              )}
              {r.status === 'collected' && isTreasurer && (
                <button className="btn btn-sm btn-primary" disabled={busy === r.id} onClick={() => accept(r.id)}>
                  Accept Funds
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
