import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Skills() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [skillId, setSkillId] = useState('');
  const [level, setLevel] = useState('Beginner');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/kitc/skills')
      .then(setData)
      .catch((e) => setError(e.message));
  }

  async function addSkill(e) {
    e.preventDefault();
    if (!skillId) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/kitc/skills', { skill_id: Number(skillId), level, is_primary: false });
      setSkillId('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeSkill(id) {
    setBusy(true);
    try {
      await api.del(`/kitc/skills/${id}`);
      load();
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
      <div className="page-title">My Skills</div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {data.my_skills.length === 0 ? (
          <div className="empty-state">No skills added yet.</div>
        ) : (
          data.my_skills.map((s) => (
            <div className="list-row" key={s.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {s.name} {s.is_primary ? '⭐' : ''}
                </div>
                <div className="muted">{s.level}</div>
              </div>
              <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => removeSkill(s.skill_id)}>
                Remove
              </button>
            </div>
          ))
        )}
      </div>

      <div className="section-title">Add a Skill</div>
      <div className="card">
        <form onSubmit={addSkill}>
          <div className="field">
            <label>Skill</label>
            <select value={skillId} onChange={(e) => setSkillId(e.target.value)} required>
              <option value="">Select…</option>
              {data.available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Level</label>
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              {data.levels.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            Add Skill
          </button>
        </form>
      </div>
    </div>
  );
}
