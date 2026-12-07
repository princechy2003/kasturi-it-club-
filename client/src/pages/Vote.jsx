import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Vote() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [selections, setSelections] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    load();
  }, [id]);

  function load() {
    setError('');
    api
      .get(`/elections/${id}/ballot`)
      .then(setData)
      .catch((e) => setError(e.message));
  }

  function pick(positionId, candidateId) {
    setSelections((s) => ({ ...s, [positionId]: candidateId }));
  }

  async function submit() {
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post(`/elections/${id}/vote`, { selections });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  if (data.already_voted || done) {
    return (
      <div>
        <div className="page-title">{data.election.title}</div>
        <div className="card" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>✅</div>
          <h3>You've already voted</h3>
          <p className="muted">Your ballot was recorded anonymously. Thank you for participating!</p>
          <button className="btn btn-secondary" onClick={() => navigate('/elections')}>
            Back to Elections
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-title">{data.election.title}</div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        Your vote is anonymous — it can't be traced back to your account.
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      {data.positions.map((position) => (
        <div className="card" key={position.id}>
          <h3>{position.name}</h3>
          {position.is_self_position && <div className="alert alert-warn">You're a candidate for this position, so you can't vote here.</div>}

          {!position.is_self_position && position.candidates.length === 0 && (
            <div className="empty-state">No candidates for this position.</div>
          )}

          {!position.is_self_position &&
            position.candidates.map((c) => (
              <label
                key={c.id}
                className={'candidate-option' + (selections[position.id] === c.id ? ' selected' : '')}
              >
                <input
                  type="radio"
                  name={`position-${position.id}`}
                  checked={selections[position.id] === c.id}
                  onChange={() => pick(position.id, c.id)}
                />
                <div className="avatar">
                  {c.photo_path ? <img src={`/uploads/candidates/${c.photo_path}`} alt="" /> : c.candidate_name[0]}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.candidate_name}</div>
                  {c.bio && (
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {c.bio.slice(0, 100)}
                      {c.bio.length > 100 ? '…' : ''}
                    </div>
                  )}
                </div>
              </label>
            ))}

          {!position.is_self_position && !data.require_all_positions && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setSelections((s) => ({ ...s, [position.id]: null }))}
              style={{ marginTop: 4 }}
            >
              Skip this position
            </button>
          )}
        </div>
      ))}

      <button className="btn btn-primary btn-block" onClick={submit} disabled={submitting}>
        {submitting ? 'Submitting…' : 'Submit Ballot'}
      </button>
    </div>
  );
}
