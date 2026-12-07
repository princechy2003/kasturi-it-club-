import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';

export default function Dashboard() {
  const { member } = useAuth();
  const [data, setData] = useState(null);
  const [announcements, setAnnouncements] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
    api.get('/announcements').then((d) => setAnnouncements(d.announcements.slice(0, 3))).catch(() => setAnnouncements([]));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const showElections = data.open_elections.length > 0 || data.candidacy_open_count > 0;

  return (
    <div>
      <div className="page-title">Hi, {member.full_name.split(' ')[0]} 👋</div>

      {data.pinned_announcement && (
        <div className="card" style={{ borderColor: 'var(--teal-400)' }}>
          <span className="badge-pill pill-open">📌 Pinned</span>
          <h3 style={{ marginTop: 8 }}>{data.pinned_announcement.title}</h3>
          <p className="muted" style={{ margin: 0 }}>
            {data.pinned_announcement.body?.slice(0, 140)}
            {data.pinned_announcement.body?.length > 140 ? '…' : ''}
          </p>
        </div>
      )}

      <div className="stat-grid">
        <Link to="/points" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-value">{data.points}</div>
          <div className="stat-label">Points</div>
        </Link>
        <Link to="/rank" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-value">{data.rank?.icon || '—'}</div>
          <div className="stat-label">{data.rank?.name || 'No Rank Yet'}</div>
        </Link>
        <Link to="/badges" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-value">{data.badge_count}</div>
          <div className="stat-label">Badges</div>
        </Link>
      </div>

      {announcements && announcements.length > 0 && (
        <>
          <div className="section-title">Announcements</div>
          <div className="card">
            {announcements.map((a) => (
              <Link to="/announcements" key={a.id} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {a.is_pinned ? '📌 ' : ''}
                    {a.title}
                  </div>
                  <div className="muted">{new Date(a.published_at).toLocaleDateString()}</div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {showElections && (
        <>
          <div className="section-title">Elections</div>
          <div className="card">
            {data.open_elections.map((e) => (
              <div className="list-row" key={e.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div>
                  <span className={'badge-pill ' + (e.has_voted ? 'pill-voted' : 'pill-open')}>
                    {e.has_voted ? 'Voted' : 'Open — cast your vote'}
                  </span>
                </div>
                <Link to={`/elections/${e.id}/vote`} className="btn btn-sm btn-primary">
                  {e.has_voted ? 'View' : 'Vote'}
                </Link>
              </div>
            ))}
            {data.candidacy_open_count > 0 && (
              <div style={{ marginTop: data.open_elections.length ? 10 : 0 }}>
                <Link to="/candidacy" className="btn btn-outline btn-sm">
                  🙋 Candidacy open — apply now
                </Link>
              </div>
            )}
          </div>
        </>
      )}

      <div className="section-title">Upcoming</div>
      <div className="card">
        {data.next_event ? (
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{data.next_event.title}</div>
              <div className="muted">
                {new Date(data.next_event.starts_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                {data.next_event.location ? ` · ${data.next_event.location}` : ''}
              </div>
            </div>
            <Link to="/events" className="btn btn-sm btn-secondary">
              View
            </Link>
          </div>
        ) : (
          <div className="empty-state">No upcoming events.</div>
        )}
      </div>

      {data.open_surveys.length > 0 && (
        <>
          <div className="section-title">Open Surveys</div>
          <div className="card">
            {data.open_surveys.map((s) => (
              <div className="list-row" key={s.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{s.title}</div>
                </div>
                <Link to={`/surveys/${s.id}`} className="btn btn-sm btn-primary">
                  Fill
                </Link>
              </div>
            ))}
          </div>
        </>
      )}

      {data.is_evaluator && (
        <>
          <div className="section-title">Evaluations</div>
          <div className="card">
            <Link to="/evaluate" className="btn btn-outline btn-block">
              📋 Go to My Evaluations
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
