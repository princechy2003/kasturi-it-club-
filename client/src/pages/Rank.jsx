import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Rank() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/kitc/rank')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">My Progress</div>

      <div className="card" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 40 }}>{data.current_rank?.icon || '🌱'}</div>
        <h3 style={{ margin: '4px 0' }}>{data.current_rank?.name || 'Unranked'}</h3>
        <p className="muted" style={{ margin: '0 0 14px' }}>{data.total} points</p>

        {data.next_rank ? (
          <>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${data.progress_pct}%` }} />
            </div>
            <p className="muted" style={{ marginTop: 8 }}>
              {data.progress_pct}% to {data.next_rank.name} ({data.next_rank.min_points} pts)
            </p>
          </>
        ) : (
          <p className="muted">You've reached the highest rank 🎉</p>
        )}
      </div>

      <div className="section-title">All Ranks</div>
      <div className="card">
        {data.all_ranks.map((r) => (
          <div className="list-row" key={r.id}>
            <div style={{ fontSize: 22 }}>{r.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</div>
              <div className="muted">{r.min_points}+ points</div>
            </div>
            {data.current_rank?.id === r.id && <span className="badge-pill pill-voted">Current</span>}
          </div>
        ))}
      </div>

      {data.history.length > 0 && (
        <>
          <div className="section-title">Rank History</div>
          <div className="card">
            {data.history.map((h) => (
              <div className="list-row" key={h.id}>
                <div style={{ flex: 1 }}>
                  {h.icon} {h.name}
                </div>
                <span className={'badge-pill ' + (h.status === 'approved' ? 'pill-voted' : 'pill-pending')}>{h.status}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
