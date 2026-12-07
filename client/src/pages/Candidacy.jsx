import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Candidacy() {
  const [elections, setElections] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [bio, setBio] = useState('');
  const [positionId, setPositionId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/elections/candidacy-open')
      .then((d) => setElections(d.elections))
      .catch((e) => setError(e.message));
  }, []);

  function openElection(id) {
    setSelectedId(id);
    setDetail(null);
    setBio('');
    setPositionId('');
    setError('');
    setSuccess('');
    api
      .get(`/elections/${id}/candidacy`)
      .then(setDetail)
      .catch((e) => setError(e.message));
  }

  async function apply(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/elections/${selectedId}/candidacy`, { position_id: Number(positionId), bio });
      setSuccess(res.message);
      openElection(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!elections) return <Loading />;

  return (
    <div>
      <div className="page-title">Run for a Position</div>

      {!selectedId && (
        <div className="card">
          {elections.length === 0 ? (
            <div className="empty-state">No elections currently accept self-nomination.</div>
          ) : (
            elections.map((e) => (
              <div className="list-row" key={e.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div>
                </div>
                <button className="btn btn-sm btn-primary" onClick={() => openElection(e.id)}>
                  Apply
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {selectedId && !detail && <Loading />}

      {selectedId && detail && (
        <div>
          <button className="btn btn-outline btn-sm" style={{ marginBottom: 14 }} onClick={() => setSelectedId(null)}>
            ← Back
          </button>
          {error && <div className="alert alert-error">{error}</div>}
          {success && <div className="alert alert-success">{success}</div>}

          <div className="card">
            <h3>{detail.election.title}</h3>
            <form onSubmit={apply}>
              <div className="field">
                <label>Position</label>
                <select value={positionId} onChange={(e) => setPositionId(e.target.value)} required>
                  <option value="">Select a position…</option>
                  {detail.positions.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.eligible || p.already_applied}>
                      {p.name} {p.already_applied ? '(already applied)' : !p.eligible ? `(${p.eligibility_summary} only)` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Why are you running?</label>
                <textarea rows={4} value={bio} onChange={(e) => setBio(e.target.value)} required />
              </div>
              <button className="btn btn-primary btn-block" disabled={busy}>
                Submit Application
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
