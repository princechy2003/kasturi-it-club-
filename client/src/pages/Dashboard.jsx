import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';

/** Whole days from today to a date, counted on calendar days, not hours. */
function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((startOfDay(target) - startOfDay(new Date())) / 86400000);
}

/** "Today at 5:00 PM", "Tomorrow", "in 3 days". */
function whenLabel(dateStr, { withTime = false } = {}) {
  const days = daysUntil(dateStr);
  if (days === null) return '';
  const time = withTime
    ? ` at ${new Date(dateStr).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : '';
  if (days === 0) return `Today${time}`;
  if (days === 1) return `Tomorrow${time}`;
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${Math.abs(days)} days ago`;
  return `in ${days} days`;
}

/** One line of the Today card. */
function TodayRow({ to, icon, title, detail, tone }) {
  return (
    <Link to={to} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
      <span aria-hidden="true" style={{ fontSize: 18, width: 24 }}>
        {icon}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{title}</div>
        {detail && (
          <div className="muted" style={tone === 'warn' ? { color: 'var(--amber-600, #b45309)' } : undefined}>
            {detail}
          </div>
        )}
      </div>
      <span className="muted" aria-hidden="true">
        ›
      </span>
    </Link>
  );
}

/**
 * The five things a member may need to act on today, built only from the
 * payload /api/dashboard already returns. Nothing here fetches.
 */
function TodayCard({ data }) {
  const rows = [];

  if (data.next_event) {
    const days = daysUntil(data.next_event.starts_at);
    const where = data.next_event.location ? ` · ${data.next_event.location}` : '';
    rows.push({
      to: '/events',
      icon: '📅',
      title: data.next_event.title,
      detail: `${whenLabel(data.next_event.starts_at, { withTime: true })}${where}`,
      tone: days === 0 ? 'warn' : undefined,
    });
  }

  const openElections = data.open_elections || [];
  const unvoted = openElections.filter((e) => !e.has_voted);
  if (openElections.length > 0) {
    rows.push({
      to: openElections.length === 1 ? `/elections/${openElections[0].id}/vote` : '/elections',
      icon: '🗳',
      title: unvoted.length > 0 ? `Vote: ${unvoted[0].title}` : openElections[0].title,
      detail:
        unvoted.length > 0
          ? `${unvoted.length} open ${unvoted.length === 1 ? 'election' : 'elections'} you have not voted in`
          : 'You have voted. Results come later.',
      tone: unvoted.length > 0 ? 'warn' : undefined,
    });
  }

  if (data.unread_announcements > 0) {
    rows.push({
      to: '/announcements',
      icon: '🔔',
      title: `${data.unread_announcements} unread ${data.unread_announcements === 1 ? 'notice' : 'notices'}`,
      detail: 'New since you last opened the notice board.',
      tone: 'warn',
    });
  }

  const membership = data.membership;
  if (membership) {
    const status = membership.membership_status;
    const days = daysUntil(membership.membership_expiry_date);
    let detail = null;
    let tone;
    if (status === 'lapsed') {
      detail = 'Lapsed. Renew to keep your membership active.';
      tone = 'warn';
    } else if (status === 'grace') {
      detail = days === null ? 'In the grace period.' : `Grace period, ${days} day(s) left.`;
      tone = 'warn';
    } else if (days !== null && days <= 30) {
      detail = days < 0 ? 'Expired. Renew now.' : `Renews ${whenLabel(membership.membership_expiry_date)}.`;
      tone = days <= 7 ? 'warn' : undefined;
    }
    if (detail) rows.push({ to: '/membership', icon: '💳', title: 'Membership fee', detail, tone });
  }

  if (data.open_task_count > 0) {
    const days = daysUntil(data.next_task_due);
    let detail = `${data.open_task_count} open ${data.open_task_count === 1 ? 'task' : 'tasks'}`;
    let tone;
    if (days !== null) {
      if (days < 0) {
        detail += `. Earliest is ${Math.abs(days)} day(s) overdue.`;
        tone = 'warn';
      } else {
        detail += `. Earliest is due ${whenLabel(data.next_task_due)}.`;
        tone = days <= 1 ? 'warn' : undefined;
      }
    }
    rows.push({ to: '/tasks', icon: '📋', title: 'Your tasks', detail, tone });
  }

  return (
    <div className="card" style={{ borderColor: rows.length ? 'var(--teal-400)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>Today</h3>
        <span className="muted">{new Date().toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
      </div>
      {rows.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 8 }}>
          Nothing needs you today. 🎉
        </div>
      ) : (
        <div style={{ marginTop: 4 }}>
          {rows.map((row) => (
            <TodayRow key={`${row.to}-${row.title}`} {...row} />
          ))}
        </div>
      )}
    </div>
  );
}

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

      <TodayCard data={data} />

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
