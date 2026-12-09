import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Announcements() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/announcements')
      .then((d) => setData(d.announcements))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading skeleton label="Loading announcements…" />;

  return (
    <div>
      <div className="page-title">Announcements</div>
      {data.length === 0 && <div className="empty-state">Nothing posted yet.</div>}
      {data.map((a) => (
        <div className="card" key={a.id}>
          <div className="row-between">
            <h3 style={{ margin: 0 }}>{a.title}</h3>
            {a.is_pinned ? <span className="badge-pill pill-open">📌 Pinned</span> : null}
          </div>
          <p className="muted" style={{ margin: '4px 0 10px' }}>
            {new Date(a.published_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}
          </p>
          <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{a.body}</p>
        </div>
      ))}
    </div>
  );
}
