import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

const QUESTION_TYPES = ['text', 'textarea', 'single_choice', 'multiple_choice', 'rating'];

export default function AdminSurveys() {
  const [surveys, setSurveys] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [viewingResults, setViewingResults] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/surveys')
      .then((d) => setSurveys(d.surveys))
      .catch((e) => setError(e.message));
  }

  async function setStatus(id, status) {
    await api.put(`/admin/surveys/${id}`, { status });
    load();
  }

  async function remove(id) {
    if (!confirm('Delete this survey?')) return;
    await api.del(`/admin/surveys/${id}`);
    load();
  }

  if (error && !surveys) return <div className="alert alert-error">{error}</div>;
  if (!surveys) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Surveys
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
          + New Survey
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {surveys.length === 0 ? (
          <div className="empty-state">No surveys yet.</div>
        ) : (
          surveys.map((s) => (
            <div className="list-row" key={s.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{s.title}</div>
                <div className="muted">{s.response_count} responses</div>
              </div>
              <span className={'badge-pill ' + (s.status === 'open' ? 'pill-open' : s.status === 'closed' ? 'pill-closed' : 'pill-pending')}>
                {s.status}
              </span>
              {s.status === 'draft' && (
                <button className="btn btn-sm btn-primary" onClick={() => setStatus(s.id, 'open')}>
                  Open
                </button>
              )}
              {s.status === 'open' && (
                <button className="btn btn-sm btn-outline" onClick={() => setStatus(s.id, 'closed')}>
                  Close
                </button>
              )}
              <button className="btn btn-sm btn-secondary" onClick={() => setViewingResults(s.id)}>
                Results
              </button>
              <button className="icon-btn" onClick={() => remove(s.id)}>
                🗑️
              </button>
            </div>
          ))
        )}
      </div>

      {creating && <CreateSurveyModal onClose={() => setCreating(false)} onSaved={load} />}
      {viewingResults && <ResultsModal surveyId={viewingResults} onClose={() => setViewingResults(null)} />}
    </div>
  );
}

function CreateSurveyModal({ onClose, onSaved }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState([{ question_text: '', question_type: 'text', options: [], is_required: true }]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function updateQ(idx, patch) {
    setQuestions((qs) => qs.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }
  function addQ() {
    setQuestions((qs) => [...qs, { question_text: '', question_type: 'text', options: [], is_required: true }]);
  }
  function removeQ(idx) {
    setQuestions((qs) => qs.filter((_, i) => i !== idx));
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/surveys', { title, description, status: 'draft', questions });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New Survey" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>

      <div className="section-title" style={{ marginTop: 12 }}>
        Questions
      </div>
      {questions.map((q, idx) => (
        <div className="card" key={idx} style={{ background: 'var(--bg)' }}>
          <div className="field">
            <label>Question {idx + 1}</label>
            <input value={q.question_text} onChange={(e) => updateQ(idx, { question_text: e.target.value })} />
          </div>
          <div className="field">
            <label>Type</label>
            <select value={q.question_type} onChange={(e) => updateQ(idx, { question_type: e.target.value })}>
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>
          {(q.question_type === 'single_choice' || q.question_type === 'multiple_choice') && (
            <div className="field">
              <label>Options (comma-separated)</label>
              <input
                value={(q.options || []).join(', ')}
                onChange={(e) => updateQ(idx, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              />
            </div>
          )}
          {questions.length > 1 && (
            <button type="button" className="btn btn-sm btn-danger" onClick={() => removeQ(idx)}>
              Remove Question
            </button>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" onClick={addQ} style={{ marginBottom: 14 }}>
        + Add Question
      </button>

      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Create Survey (Draft)
      </button>
    </Modal>
  );
}

function ResultsModal({ surveyId, onClose }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/admin/surveys/${surveyId}/results`).then(setData);
  }, [surveyId]);

  if (!data) return <Modal title="Loading…" onClose={onClose}><Loading /></Modal>;

  return (
    <Modal title={`Results — ${data.response_count} responses`} onClose={onClose}>
      {data.results.map((r) => (
        <div key={r.question.id} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>{r.question.question_text}</div>
          {r.answers.length === 0 ? (
            <div className="muted">No answers yet.</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {r.answers.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </Modal>
  );
}
