import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

const TABS = ['overview', 'positions', 'candidates', 'results'];

export default function AdminElectionDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [busy, setBusy] = useState(false);
  const [posModal, setPosModal] = useState(null); // null | 'new' | position obj
  const [candModal, setCandModal] = useState(null); // null | 'new' | candidate obj
  const [results, setResults] = useState(null);

  useEffect(() => {
    load();
  }, [id]);

  function load() {
    api
      .get(`/admin/elections/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }

  function loadResults() {
    api
      .get(`/admin/elections/${id}/results`)
      .then(setResults)
      .catch((e) => setError(e.message));
  }

  async function setStatus(status) {
    setBusy(true);
    setError('');
    try {
      await api.put(`/admin/elections/${id}`, { status });
      load();
      if (status === 'open') {
        await api.post(`/admin/elections/${id}/voters/init`, {});
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePosition(positionId) {
    if (!confirm('Delete this position and its candidates?')) return;
    await api.del(`/admin/elections/positions/${positionId}`);
    load();
  }

  async function deleteCandidate(candidateId) {
    if (!confirm('Delete this candidate?')) return;
    await api.del(`/admin/elections/candidates/${candidateId}`);
    load();
  }

  async function reviewCandidate(candidateId, decision) {
    await api.post(`/admin/elections/candidates/${candidateId}/review`, { decision });
    load();
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const { election, positions, candidates } = data;
  const pendingApplications = candidates.filter((c) => c.application_status === 'self_pending');

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          {election.title}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {election.status === 'draft' && (
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => setStatus('open')}>
              Open Election
            </button>
          )}
          {election.status === 'open' && (
            <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => setStatus('closed')}>
              Close Election
            </button>
          )}
          {election.status === 'closed' && (
            <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => setStatus('draft')}>
              Reopen as Draft
            </button>
          )}
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="tab-bar">
        {TABS.map((t) => (
          <button
            key={t}
            className={'tab-btn' + (tab === t ? ' active' : '')}
            onClick={() => {
              setTab(t);
              if (t === 'results') loadResults();
            }}
          >
            {t === 'candidates' && pendingApplications.length > 0 ? `Candidates (${pendingApplications.length} pending)` : t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="card">
          <div className="list-row">
            <div className="muted" style={{ flex: 1 }}>
              Status
            </div>
            <span className="badge-pill pill-open">{election.status}</span>
          </div>
          <div className="list-row">
            <div className="muted" style={{ flex: 1 }}>
              Self-nomination
            </div>
            <div>{election.candidacy_open ? 'Open' : 'Closed'}</div>
          </div>
          <div className="list-row">
            <div className="muted" style={{ flex: 1 }}>
              Require all positions to vote
            </div>
            <div>{election.require_all_positions ? 'Yes' : 'No'}</div>
          </div>
          <div className="list-row">
            <div className="muted" style={{ flex: 1 }}>
              Allow self-vote
            </div>
            <div>{election.allow_self_vote ? 'Yes' : 'No'}</div>
          </div>
          <button
            className="btn btn-outline btn-sm"
            style={{ marginTop: 10 }}
            onClick={async () => {
              await api.put(`/admin/elections/${id}`, { candidacy_open: !election.candidacy_open });
              load();
            }}
          >
            {election.candidacy_open ? 'Close' : 'Open'} Self-Nomination
          </button>
        </div>
      )}

      {tab === 'positions' && (
        <div>
          <button className="btn btn-sm btn-primary" style={{ marginBottom: 12 }} onClick={() => setPosModal('new')}>
            + Add Position
          </button>
          <div className="card">
            {positions.length === 0 ? (
              <div className="empty-state">No positions yet.</div>
            ) : (
              positions.map((p) => (
                <div className="list-row" key={p.id}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</div>
                    <div className="muted">{p.eligible_academic_levels || 'Open to all classes'}</div>
                  </div>
                  <button className="icon-btn" onClick={() => setPosModal(p)}>
                    ✏️
                  </button>
                  <button className="icon-btn" onClick={() => deletePosition(p.id)}>
                    🗑️
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'candidates' && (
        <div>
          {pendingApplications.length > 0 && (
            <>
              <div className="section-title">Pending Self-Applications</div>
              <div className="card">
                {pendingApplications.map((c) => (
                  <div className="list-row" key={c.id}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{c.candidate_name}</div>
                      <div className="muted">{c.position_name}</div>
                    </div>
                    <button className="btn btn-sm btn-primary" onClick={() => reviewCandidate(c.id, 'approve')}>
                      Approve
                    </button>
                    <button className="btn btn-sm btn-danger" onClick={() => reviewCandidate(c.id, 'reject')}>
                      Reject
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          <button className="btn btn-sm btn-primary" style={{ marginBottom: 12 }} onClick={() => setCandModal('new')} disabled={positions.length === 0}>
            + Add Candidate
          </button>
          <div className="card">
            {candidates.filter((c) => c.application_status !== 'self_pending').length === 0 ? (
              <div className="empty-state">No candidates yet.</div>
            ) : (
              candidates
                .filter((c) => c.application_status !== 'self_pending')
                .map((c) => (
                  <div className="list-row" key={c.id}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{c.candidate_name}</div>
                      <div className="muted">
                        {c.position_name} {!c.is_active ? '· inactive' : ''}
                      </div>
                    </div>
                    <button className="icon-btn" onClick={() => setCandModal(c)}>
                      ✏️
                    </button>
                    <button className="icon-btn" onClick={() => deleteCandidate(c.id)}>
                      🗑️
                    </button>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {tab === 'results' && (
        <div>
          {!results ? (
            <Loading />
          ) : (
            <>
              <div className="card">
                <div className="muted">
                  Turnout: {results.turnout.voted} / {results.turnout.total_voters} voted
                </div>
              </div>
              {results.positions.map((p) => (
                <div className="card" key={p.position_id}>
                  <h3>{p.position_name}</h3>
                  {p.candidates.length === 0 ? (
                    <div className="empty-state">No candidates.</div>
                  ) : (
                    p.candidates.map((c, idx) => (
                      <div className="list-row" key={c.candidate_id}>
                        <div style={{ fontWeight: 700, width: 20 }}>{idx + 1}</div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{c.candidate_name}</div>
                          <div className="muted">
                            {c.student_votes} votes ({c.student_pct}%)
                            {c.eval_count > 0 ? ` · Eval avg ${c.eval_avg_pct}%` : ''}
                          </div>
                        </div>
                        <div style={{ fontWeight: 700 }}>{c.combined_score}%</div>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {posModal && (
        <PositionModal
          position={posModal === 'new' ? null : posModal}
          electionId={id}
          onClose={() => setPosModal(null)}
          onSaved={load}
        />
      )}
      {candModal && (
        <CandidateModal
          candidate={candModal === 'new' ? null : candModal}
          electionId={id}
          positions={positions}
          onClose={() => setCandModal(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

function PositionModal({ position, electionId, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: position?.name || '',
    display_order: position?.display_order || 0,
    eligible_academic_levels: position?.eligible_academic_levels || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (position) {
        await api.put(`/admin/elections/positions/${position.id}`, form);
      } else {
        await api.post(`/admin/elections/${electionId}/positions`, form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={position ? 'Edit Position' : 'Add Position'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Display Order</label>
        <input type="number" value={form.display_order} onChange={(e) => setForm((f) => ({ ...f, display_order: e.target.value }))} />
      </div>
      <div className="field">
        <label>Eligible Classes (comma-separated, blank = everyone)</label>
        <input
          value={form.eligible_academic_levels}
          onChange={(e) => setForm((f) => ({ ...f, eligible_academic_levels: e.target.value }))}
          placeholder="e.g. Class 12, Bachelor"
        />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}

function CandidateModal({ candidate, electionId, positions, onClose, onSaved }) {
  const [form, setForm] = useState({
    position_id: candidate?.position_id || positions[0]?.id || '',
    candidate_name: candidate?.candidate_name || '',
    bio: candidate?.bio || '',
    is_active: candidate?.is_active ?? true,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (candidate) {
        await api.put(`/admin/elections/candidates/${candidate.id}`, form);
      } else {
        await api.post(`/admin/elections/${electionId}/candidates`, form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={candidate ? 'Edit Candidate' : 'Add Candidate'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      {!candidate && (
        <div className="field">
          <label>Position</label>
          <select value={form.position_id} onChange={(e) => setForm((f) => ({ ...f, position_id: e.target.value }))}>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label>Candidate Name</label>
        <input value={form.candidate_name} onChange={(e) => setForm((f) => ({ ...f, candidate_name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Bio / Statement</label>
        <textarea rows={3} value={form.bio} onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))} />
      </div>
      {candidate && (
        <label className="candidate-option" style={{ padding: 10 }}>
          <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
          Active (visible on ballot)
        </label>
      )}
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
