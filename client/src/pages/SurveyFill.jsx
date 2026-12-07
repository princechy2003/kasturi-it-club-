import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function SurveyFill() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/surveys/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  function setAnswer(qid, value) {
    setAnswers((a) => ({ ...a, [qid]: value }));
  }

  function toggleMulti(qid, option) {
    setAnswers((a) => {
      const current = Array.isArray(a[qid]) ? a[qid] : [];
      const next = current.includes(option) ? current.filter((v) => v !== option) : [...current, option];
      return { ...a, [qid]: next };
    });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post(`/surveys/${id}/submit`, { answers });
      navigate('/surveys');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">{data.survey.title}</div>
      {data.survey.description && <p className="muted" style={{ marginTop: -8 }}>{data.survey.description}</p>}
      {error && <div className="alert alert-error">{error}</div>}

      <form onSubmit={submit}>
        {data.questions.map((q) => (
          <div className="card" key={q.id}>
            <label style={{ fontWeight: 600, fontSize: 14, display: 'block', marginBottom: 10 }}>
              {q.question_text} {q.is_required ? <span style={{ color: 'var(--danger)' }}>*</span> : null}
            </label>

            {q.question_type === 'text' && (
              <input value={answers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} required={!!q.is_required} />
            )}
            {q.question_type === 'textarea' && (
              <textarea rows={3} value={answers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} required={!!q.is_required} />
            )}
            {q.question_type === 'single_choice' &&
              q.options.map((opt) => (
                <label key={opt} className="candidate-option" style={{ padding: 10 }}>
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    checked={answers[q.id] === opt}
                    onChange={() => setAnswer(q.id, opt)}
                    required={!!q.is_required}
                  />
                  <span>{opt}</span>
                </label>
              ))}
            {q.question_type === 'multiple_choice' &&
              q.options.map((opt) => (
                <label key={opt} className="candidate-option" style={{ padding: 10 }}>
                  <input
                    type="checkbox"
                    checked={(answers[q.id] || []).includes(opt)}
                    onChange={() => toggleMulti(q.id, opt)}
                  />
                  <span>{opt}</span>
                </label>
              ))}
            {q.question_type === 'rating' && (
              <select value={answers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} required={!!q.is_required}>
                <option value="">Select…</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}

        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Submitting…' : 'Submit Survey'}
        </button>
      </form>
    </div>
  );
}
