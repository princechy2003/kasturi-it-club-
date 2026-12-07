import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Surveys() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/surveys')
      .then((d) => setData(d.surveys))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">Surveys</div>
      {data.length === 0 && <div className="empty-state">No open surveys right now.</div>}
      {data.map((s) => (
        <div className="card" key={s.id}>
          <div className="row-between">
            <h3 style={{ margin: 0 }}>{s.title}</h3>
            {s.already_filled && <span className="badge-pill pill-voted">Completed</span>}
          </div>
          {s.description && <p className="muted" style={{ margin: '6px 0' }}>{s.description}</p>}
          <p className="muted" style={{ margin: '0 0 10px' }}>
            {s.question_count} question{s.question_count === 1 ? '' : 's'}
          </p>
          {!s.already_filled && (
            <Link to={`/surveys/${s.id}`} className="btn btn-sm btn-primary">
              Fill Out
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
