import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';

const LIST_TYPES = ['class', 'semester', 'section', 'skill'];
const LIST_LABELS = { class: 'Class', semester: 'Semester', section: 'Section', skill: 'Skill / Interest' };

export default function AdminProfileOptions() {
  const [listType, setListType] = useState('class');
  const [options, setOptions] = useState(null);
  const [newLabel, setNewLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, [listType]);

  function load() {
    api
      .get(`/admin/profile-options/${listType}`)
      .then((d) => setOptions(d.options))
      .catch((e) => setError(e.message));
  }

  async function add(e) {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/profile-options/${listType}`, { label: newLabel.trim(), display_order: (options?.length || 0) });
      setNewLabel('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(opt) {
    await api.put(`/admin/profile-options/option/${opt.id}`, { label: opt.label, display_order: opt.display_order, is_active: !opt.is_active });
    load();
  }

  async function remove(id) {
    if (!confirm('Delete this option?')) return;
    await api.del(`/admin/profile-options/option/${id}`);
    load();
  }

  return (
    <div>
      <div className="page-title">Profile Lists</div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="tab-bar">
        {LIST_TYPES.map((t) => (
          <button key={t} className={'tab-btn' + (listType === t ? ' active' : '')} onClick={() => setListType(t)}>
            {LIST_LABELS[t]}
          </button>
        ))}
      </div>

      {!options ? (
        <Loading />
      ) : (
        <div className="card">
          {options.length === 0 ? (
            <div className="empty-state">No options yet.</div>
          ) : (
            options.map((o) => (
              <div className="list-row" key={o.id} style={{ opacity: o.is_active ? 1 : 0.5 }}>
                <div style={{ flex: 1 }}>{o.label}</div>
                <button className="btn btn-sm btn-outline" onClick={() => toggleActive(o)}>
                  {o.is_active ? 'Disable' : 'Enable'}
                </button>
                <button className="icon-btn" onClick={() => remove(o.id)}>
                  🗑️
                </button>
              </div>
            ))
          )}

          <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <input placeholder={`Add ${LIST_LABELS[listType]}…`} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} style={{ flex: 1 }} />
            <button className="btn btn-primary btn-sm" disabled={busy}>
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
