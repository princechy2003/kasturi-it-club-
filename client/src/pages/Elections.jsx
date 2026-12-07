import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Elections() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/elections')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">Elections</div>

      {data.elections.length === 0 && <div className="empty-state">No elections yet.</div>}

      {data.elections.map((e) => (
        <div className="card" key={e.id}>
          <div className="row-between">
            <h3 style={{ margin: 0 }}>{e.title}</h3>
            <span className={'badge-pill ' + (e.status === 'open' ? 'pill-open' : 'pill-closed')}>{e.status}</span>
          </div>
          <p className="muted" style={{ margin: '6px 0 12px' }}>
            {e.candidate_count} candidate{e.candidate_count === 1 ? '' : 's'}
          </p>

          {e.status === 'open' && (
            <Link to={`/elections/${e.id}/vote`} className="btn btn-sm btn-primary">
              {e.has_voted ? 'View Ballot' : 'Vote Now'}
            </Link>
          )}

          {data.is_evaluator && e.eval_counts && (
            <div className="muted" style={{ marginTop: 8 }}>
              Evaluations: {e.eval_counts.completed}/{e.eval_counts.assigned} completed
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
