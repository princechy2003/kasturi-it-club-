import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const cards = [
    { label: 'Pending Members', value: data.pending_members, to: '/admin/members?status=pending' },
    { label: 'Active Members', value: data.active_members, to: '/admin/members' },
    { label: 'Open Elections', value: data.open_elections, to: '/admin/elections' },
    { label: 'Pending Candidates', value: data.pending_candidates, to: '/admin/elections' },
    { label: 'Upcoming Events', value: data.upcoming_events, to: '/admin/events' },
    { label: 'New Suggestions', value: data.new_suggestions, to: '/admin/suggestions' },
    { label: 'Pending Rank Approvals', value: data.pending_ranks, to: '/admin/ranks' },
    { label: 'Pending Fees (Rs)', value: data.pending_fees_amount, to: '/admin/fees' },
  ];

  return (
    <div>
      <div className="page-title">Admin Dashboard</div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 20 }}>
        {cards.map((c) => (
          <Link key={c.label} to={c.to} className="card" style={{ textDecoration: 'none', marginBottom: 0 }}>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--teal-700)' }}>{c.value}</div>
            <div className="muted">{c.label}</div>
          </Link>
        ))}
      </div>

      <div className="section-title">Recently Registered</div>
      <div className="card">
        {data.recent_members.length === 0 ? (
          <div className="empty-state">No members yet.</div>
        ) : (
          data.recent_members.map((m) => (
            <div className="list-row" key={m.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{m.full_name}</div>
                <div className="muted">{m.member_id}</div>
              </div>
              <span className={'badge-pill ' + (m.status === 'active' ? 'pill-voted' : 'pill-pending')}>{m.status}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
