import { useEffect, useState } from 'react';
import { BarChart3, Plus } from 'lucide-react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';

export default function Polls() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/polls')
      .then(setData)
      .catch((e) => setError(e.message));
  }

  async function vote(pollId, optionIndex) {
    setBusyId(pollId);
    setError('');
    try {
      await api.post(`/polls/${pollId}/vote`, { option_index: optionIndex });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={20} /> Polls
        </div>
        {data.can_create && (
          <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
            <Plus size={14} style={{ marginRight: 4 }} /> New Poll
          </button>
        )}
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {data.polls.length === 0 ? (
        <div className="empty-state">No polls yet.</div>
      ) : (
        data.polls.map((p) => {
          const totalVotes = Object.values(p.results).reduce((a, b) => a + b, 0);
          return (
            <div className="card" key={p.id}>
              <div className="row-between">
                <h3 style={{ margin: 0 }}>{p.question}</h3>
                <span className={'badge-pill ' + (p.status === 'open' ? 'pill-open' : 'pill-closed')}>{p.status}</span>
              </div>
              {p.subgroup_name && <p className="muted" style={{ margin: '4px 0' }}>{p.subgroup_name}</p>}

              <div style={{ marginTop: 10 }}>
                {p.options.map((opt, idx) => {
                  const count = p.results[idx] || 0;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                  const isMine = p.my_vote === idx;
                  const showResults = p.my_vote !== null || p.status === 'closed';
                  return (
                    <div key={idx} style={{ marginBottom: 8 }}>
                      {showResults ? (
                        <div>
                          <div className="row-between" style={{ marginBottom: 3 }}>
                            <span style={{ fontSize: 13, fontWeight: isMine ? 700 : 500 }}>
                              {opt} {isMine ? '✓' : ''}
                            </span>
                            <span className="muted">{pct}%</span>
                          </div>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      ) : (
                        <button
                          className="btn btn-outline btn-sm btn-block"
                          disabled={busyId === p.id || p.status !== 'open'}
                          onClick={() => vote(p.id, idx)}
                          style={{ textAlign: 'left', justifyContent: 'flex-start' }}
                        >
                          {opt}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="muted" style={{ marginTop: 4 }}>
                {totalVotes} vote{totalVotes === 1 ? '' : 's'}
              </div>
            </div>
          );
        })
      )}

      {creating && <CreatePollModal onClose={() => setCreating(false)} onSaved={load} />}
    </div>
  );
}

function CreatePollModal({ onClose, onSaved }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [scope, setScope] = useState('subgroup');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function updateOption(idx, val) {
    setOptions((o) => o.map((v, i) => (i === idx ? val : v)));
  }
  function addOption() {
    setOptions((o) => [...o, '']);
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/polls', { question, options, scope });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New Poll" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Question</label>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} />
      </div>
      <div className="field">
        <label>Scope</label>
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="subgroup">My Subgroup</option>
          <option value="club">Whole Club (leadership only)</option>
        </select>
      </div>
      <div className="field">
        <label>Options</label>
        {options.map((opt, idx) => (
          <input key={idx} value={opt} onChange={(e) => updateOption(idx, e.target.value)} placeholder={`Option ${idx + 1}`} style={{ marginBottom: 8 }} />
        ))}
        <button type="button" className="btn btn-outline btn-sm" onClick={addOption}>
          + Add Option
        </button>
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save} style={{ marginTop: 10 }}>
        Create Poll
      </button>
    </Modal>
  );
}
