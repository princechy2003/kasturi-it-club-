import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Evaluate() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/evaluate')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  async function openAssignment(a) {
    if (a.assignment_id) {
      navigate(`/evaluate/${a.assignment_id}`);
      return;
    }
    // Open-mode template: create the assignment just-in-time.
    setStarting(a.candidate_id);
    try {
      const res = await api.post('/evaluate/start', {
        election: a.election_id,
        template: a.template_id,
        candidate: a.candidate_id,
      });
      navigate(`/evaluate/${res.assignment_id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(null);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">My Evaluations</div>
      <p className="muted" style={{ marginTop: -8 }}>
        {data.evaluator_label} view · {data.pending} pending, {data.completed} completed
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {data.assignments.length === 0 ? (
          <div className="empty-state">No evaluations assigned to you.</div>
        ) : (
          data.assignments.map((a) => (
            <div className="list-row" key={`${a.candidate_id}-${a.assignment_id || a.template_id}`}>
              <div className="avatar">
                {a.photo_path ? <img src={`/uploads/candidates/${a.photo_path}`} alt="" /> : a.candidate_name[0]}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{a.candidate_name}</div>
                <div className="muted">
                  {a.position_name} · {a.election_title}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={'badge-pill ' + (a.status === 'completed' ? 'pill-voted' : 'pill-pending')}>{a.status}</span>
                <div style={{ marginTop: 6 }}>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={starting === a.candidate_id}
                    onClick={() => openAssignment(a)}
                  >
                    {a.status === 'completed' ? 'View' : 'Evaluate'}
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
