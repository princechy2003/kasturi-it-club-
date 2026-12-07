import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Fees() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/fees')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">My Fees</div>

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-value" style={{ color: 'var(--success)' }}>
            Rs {data.summary.paid}
          </div>
          <div className="stat-label">Paid</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ color: 'var(--warn)' }}>
            Rs {data.summary.pending}
          </div>
          <div className="stat-label">Pending</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">Rs {data.summary.waived}</div>
          <div className="stat-label">Waived</div>
        </div>
      </div>

      <div className="section-title">History</div>
      <div className="card">
        {data.history.length === 0 ? (
          <div className="empty-state">No fee records yet.</div>
        ) : (
          data.history.map((f) => (
            <div className="list-row" key={f.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{f.fee_type_name}</div>
                <div className="muted">{new Date(f.created_at).toLocaleDateString()}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700 }}>Rs {f.amount}</div>
                <span
                  className={
                    'badge-pill ' + (f.status === 'paid' ? 'pill-voted' : f.status === 'waived' ? 'pill-closed' : 'pill-pending')
                  }
                >
                  {f.status}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
