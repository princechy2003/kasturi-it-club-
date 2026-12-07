import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function EvaluateCandidate() {
  const { assignmentId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [scores, setScores] = useState({});
  const [comments, setComments] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/evaluate/${assignmentId}`)
      .then((d) => {
        setData(d);
        if (d.existing) {
          const s = {};
          for (const row of d.existing.scores) s[row.criterion_id] = row.points;
          setScores(s);
          setComments(d.existing.evaluation.comments || '');
        }
      })
      .catch((e) => setError(e.message));
  }, [assignmentId]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post(`/evaluate/${assignmentId}/submit`, { scores, comments });
      navigate('/evaluate');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const readOnly = data.assignment.status === 'completed';
  const totalMax = data.criteria.reduce((sum, c) => sum + Number(c.max_points), 0);

  return (
    <div>
      <div className="page-title">{data.assignment.candidate_name}</div>
      <p className="muted" style={{ marginTop: -8 }}>
        {data.assignment.position_name} · {data.assignment.election_title}
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      {data.assignment.bio && (
        <div className="card">
          <h3>Candidate Statement</h3>
          <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{data.assignment.bio}</p>
        </div>
      )}

      {data.statements?.length > 0 && (
        <div className="card">
          <h3>Additional Statements</h3>
          {data.statements.map((s) => (
            <div key={s.id} style={{ marginBottom: 10 }}>
              {s.prompt && <div className="muted">{s.prompt}</div>}
              <div style={{ fontSize: 14 }}>{s.statement}</div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit}>
        <div className="card">
          <h3>Scoring {readOnly && <span className="badge-pill pill-voted">Submitted</span>}</h3>
          {data.criteria.map((c) => (
            <div className="field" key={c.id}>
              <label>
                {c.name} (0–{c.max_points})
              </label>
              <input
                type="number"
                min={0}
                max={c.max_points}
                value={scores[c.id] ?? ''}
                disabled={readOnly}
                required={!!c.is_required}
                onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))}
              />
              {c.description && <div className="field-hint">{c.description}</div>}
            </div>
          ))}
          <div className="muted">Maximum total: {totalMax} points</div>
        </div>

        <div className="card">
          <h3>Comments</h3>
          <textarea rows={3} value={comments} disabled={readOnly} onChange={(e) => setComments(e.target.value)} />
        </div>

        {!readOnly && (
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit Evaluation'}
          </button>
        )}
      </form>
    </div>
  );
}
