import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminEvaluations() {
  const [templates, setTemplates] = useState(null);
  const [elections, setElections] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(null);

  useEffect(() => {
    load();
    api.get('/admin/elections').then((d) => setElections(d.elections));
  }, []);

  function load() {
    api
      .get('/admin/evaluations/templates')
      .then((d) => setTemplates(d.templates))
      .catch((e) => setError(e.message));
  }

  if (error && !templates) return <div className="alert alert-error">{error}</div>;
  if (!templates) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Evaluation Templates
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
          + New Template
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {templates.length === 0 ? (
          <div className="empty-state">No evaluation templates yet.</div>
        ) : (
          templates.map((t) => (
            <div className="list-row" key={t.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</div>
                <div className="muted">
                  {t.election_title} · {t.criteria_count} criteria · {t.assignment_count} assignments · {t.mode} mode
                </div>
              </div>
              <span className={'badge-pill ' + (t.status === 'active' ? 'pill-open' : 'pill-closed')}>{t.status}</span>
              <button className="btn btn-sm btn-outline" onClick={() => setManaging(t.id)}>
                Manage
              </button>
            </div>
          ))
        )}
      </div>

      {creating && <CreateTemplateModal elections={elections} onClose={() => setCreating(false)} onSaved={load} />}
      {managing && <ManageTemplateModal templateId={managing} onClose={() => setManaging(null)} onSaved={load} />}
    </div>
  );
}

function CreateTemplateModal({ elections, onClose, onSaved }) {
  const [form, setForm] = useState({ election_id: elections[0]?.id || '', name: '', description: '', mode: 'assigned' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/evaluations/templates', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New Evaluation Template" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Election</label>
        <select value={form.election_id} onChange={(e) => setForm((f) => ({ ...f, election_id: e.target.value }))}>
          {elections.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Mode</label>
        <select value={form.mode} onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}>
          <option value="assigned">Assigned (evaluators are bulk-assigned candidates)</option>
          <option value="open">Open (any evaluator can pick any candidate)</option>
        </select>
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Create
      </button>
    </Modal>
  );
}

function ManageTemplateModal({ templateId, onClose, onSaved }) {
  const [data, setData] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [critForm, setCritForm] = useState({ name: '', description: '', max_points: 10, weight: 1, is_required: true });

  useEffect(() => {
    load();
  }, [templateId]);

  function load() {
    api.get(`/admin/evaluations/templates/${templateId}`).then(setData);
    api.get(`/admin/evaluations/templates/${templateId}/progress`).then((d) => setProgress(d.progress));
  }

  async function addCriterion(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/evaluations/templates/${templateId}/criteria`, critForm);
      setCritForm({ name: '', description: '', max_points: 10, weight: 1, is_required: true });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeCriterion(id) {
    await api.del(`/admin/evaluations/criteria/${id}`);
    load();
  }

  async function activateTemplate() {
    await api.put(`/admin/evaluations/templates/${templateId}`, { status: 'active' });
    load();
    onSaved();
  }

  async function assignAll() {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/admin/evaluations/templates/${templateId}/assign-all`, {});
      setSuccess(`Created ${res.created} new assignments (${res.evaluator_count} evaluators × ${res.candidate_count} candidates).`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Modal title="Loading…" onClose={onClose}><Loading /></Modal>;

  return (
    <Modal title={data.template.name} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="row-between">
        <span className={'badge-pill ' + (data.template.status === 'active' ? 'pill-open' : 'pill-closed')}>{data.template.status}</span>
        {data.template.status !== 'active' && (
          <button className="btn btn-sm btn-primary" onClick={activateTemplate}>
            Activate
          </button>
        )}
      </div>

      <div className="section-title">Criteria</div>
      {data.criteria.length === 0 ? (
        <div className="empty-state">No criteria yet.</div>
      ) : (
        data.criteria.map((c) => (
          <div className="list-row" key={c.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
              <div className="muted">Max {c.max_points} pts</div>
            </div>
            <button className="icon-btn" onClick={() => removeCriterion(c.id)}>
              🗑️
            </button>
          </div>
        ))
      )}

      <form onSubmit={addCriterion} style={{ marginTop: 10 }}>
        <div className="field">
          <label>New Criterion Name</label>
          <input value={critForm.name} onChange={(e) => setCritForm((f) => ({ ...f, name: e.target.value }))} required />
        </div>
        <div className="field">
          <label>Max Points</label>
          <input type="number" value={critForm.max_points} onChange={(e) => setCritForm((f) => ({ ...f, max_points: e.target.value }))} required />
        </div>
        <button className="btn btn-outline btn-sm" disabled={busy}>
          + Add Criterion
        </button>
      </form>

      {data.template.mode === 'assigned' && (
        <>
          <div className="section-title">Bulk Assign</div>
          <button className="btn btn-secondary btn-block" disabled={busy} onClick={assignAll}>
            Assign All Teachers/Principals to All Candidates
          </button>
        </>
      )}

      {progress && progress.length > 0 && (
        <>
          <div className="section-title">Progress</div>
          {progress.map((p) => (
            <div className="list-row" key={p.evaluator_id}>
              <div style={{ flex: 1 }}>{p.full_name}</div>
              <div className="muted">
                {p.completed}/{p.assigned}
              </div>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}
