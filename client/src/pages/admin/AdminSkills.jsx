import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminSkills() {
  const [skills, setSkills] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/skills')
      .then((d) => setSkills(d.skills))
      .catch((e) => setError(e.message));
  }

  async function remove(id) {
    if (!confirm('Delete this skill?')) return;
    await api.del(`/admin/skills/${id}`);
    load();
  }

  if (error && !skills) return <div className="alert alert-error">{error}</div>;
  if (!skills) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Skills
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New Skill
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {skills.map((s) => (
          <div className="list-row" key={s.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{s.name}</div>
              <div className="muted">{s.member_count} members</div>
            </div>
            <button className="icon-btn" onClick={() => setEditing(s)}>
              ✏️
            </button>
            <button className="icon-btn" onClick={() => remove(s.id)}>
              🗑️
            </button>
          </div>
        ))}
      </div>

      {editing && <SkillModal skill={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function SkillModal({ skill, onClose, onSaved }) {
  const [form, setForm] = useState({ name: skill?.name || '', description: skill?.description || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (skill) {
        await api.put(`/admin/skills/${skill.id}`, form);
      } else {
        await api.post('/admin/skills', form);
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
    <Modal title={skill ? 'Edit Skill' : 'New Skill'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
