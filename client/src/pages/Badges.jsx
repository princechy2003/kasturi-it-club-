import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Badges() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/kitc/badges')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const mineIds = new Set(data.my_badges.map((b) => b.badge_id));

  return (
    <div>
      <div className="page-title">Badges</div>

      <div className="section-title">Earned ({data.my_badges.length})</div>
      <div className="card">
        {data.my_badges.length === 0 ? (
          <div className="empty-state">No badges yet — keep contributing!</div>
        ) : (
          data.my_badges.map((b) => (
            <div className="list-row" key={b.id}>
              <div style={{ fontSize: 22 }}>{b.icon}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</div>
                <div className="muted">{b.description}</div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="section-title">Badge Catalog</div>
      <div className="card">
        {data.catalog.map((b) => (
          <div className="list-row" key={b.id} style={{ opacity: mineIds.has(b.id) ? 1 : 0.5 }}>
            <div style={{ fontSize: 22 }}>{b.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</div>
              <div className="muted">{b.description}</div>
            </div>
            {mineIds.has(b.id) && <span className="badge-pill pill-voted">Earned</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
