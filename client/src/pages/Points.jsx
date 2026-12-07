import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Points() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/kitc/points')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">Points</div>
      <div className="card" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 34, fontWeight: 800, color: 'var(--teal-700)' }}>{data.total}</div>
        <div className="muted">Total Points</div>
      </div>

      <div className="section-title">History</div>
      <div className="card">
        {data.history.length === 0 ? (
          <div className="empty-state">No point activity yet.</div>
        ) : (
          data.history.map((h) => (
            <div className="list-row" key={h.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{h.reason || 'Points awarded'}</div>
                <div className="muted">
                  {h.awarded_by_name ? `by ${h.awarded_by_name} · ` : ''}
                  {new Date(h.created_at).toLocaleDateString()}
                </div>
              </div>
              <div style={{ fontWeight: 700, color: Number(h.points) >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                {Number(h.points) >= 0 ? '+' : ''}
                {h.points}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
