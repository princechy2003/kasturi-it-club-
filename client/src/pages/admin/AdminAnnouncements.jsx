import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminAnnouncements() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/announcements')
      .then((d) => setItems(d.announcements))
      .catch((e) => setError(e.message));
  }

  async function remove(id) {
    if (!confirm('Delete this announcement?')) return;
    await api.del(`/admin/announcements/${id}`);
    load();
  }

  if (error && !items) return <div className="alert alert-error">{error}</div>;
  if (!items) return <Loading />;

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0 }}>
          Announcements
        </div>
        <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>
          + New
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {items.length === 0 ? (
          <div className="empty-state">Nothing posted yet.</div>
        ) : (
          items.map((a) => (
            <div className="list-row" key={a.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {a.is_pinned ? '📌 ' : ''}
                  {a.title}
                </div>
                <div className="muted">{a.audience} audience</div>
              </div>
              <button className="icon-btn" onClick={() => setEditing(a)}>
                ✏️
              </button>
              <button className="icon-btn" onClick={() => remove(a.id)}>
                🗑️
              </button>
            </div>
          ))
        )}
      </div>

      {editing && <AnnouncementModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function AnnouncementModal({ item, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: item?.title || '',
    body: item?.body || '',
    audience: item?.audience || 'all',
    is_pinned: item?.is_pinned || false,
    published_at: item?.published_at ? item.published_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
    expires_at: item?.expires_at ? item.expires_at.slice(0, 10) : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (item) {
        await api.put(`/admin/announcements/${item.id}`, form);
      } else {
        await api.post('/admin/announcements', form);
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
    <Modal title={item ? 'Edit Announcement' : 'New Announcement'} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Title</label>
        <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </div>
      <div className="field">
        <label>Body</label>
        <textarea rows={4} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
      </div>
      <div className="field">
        <label>Audience</label>
        <select value={form.audience} onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value }))}>
          <option value="all">Everyone</option>
          <option value="members">Members</option>
          <option value="officers">Officers</option>
        </select>
      </div>
      <div className="field">
        <label>Publish Date</label>
        <input type="date" value={form.published_at} onChange={(e) => setForm((f) => ({ ...f, published_at: e.target.value }))} />
      </div>
      <div className="field">
        <label>Expires (optional)</label>
        <input type="date" value={form.expires_at} onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))} />
      </div>
      <label className="candidate-option" style={{ padding: 10 }}>
        <input type="checkbox" checked={form.is_pinned} onChange={(e) => setForm((f) => ({ ...f, is_pinned: e.target.checked }))} />
        Pin to top
      </label>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
