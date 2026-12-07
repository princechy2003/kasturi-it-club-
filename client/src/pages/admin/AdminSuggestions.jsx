import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';

export default function AdminSuggestions() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/admin/suggestions')
      .then((d) => setItems(d.suggestions))
      .catch((e) => setError(e.message));
  }

  if (error && !items) return <div className="alert alert-error">{error}</div>;
  if (!items) return <Loading />;

  return (
    <div>
      <div className="page-title">Suggestions</div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {items.length === 0 ? (
          <div className="empty-state">No suggestions yet.</div>
        ) : (
          items.map((s) => (
            <div className="list-row" key={s.id} style={{ cursor: 'pointer' }} onClick={() => setViewing(s)}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{s.subject}</div>
                <div className="muted">
                  {s.full_name || 'Unknown'} · {new Date(s.created_at).toLocaleDateString()}
                </div>
              </div>
              <span
                className={
                  'badge-pill ' + (s.status === 'new' ? 'pill-pending' : s.status === 'resolved' ? 'pill-voted' : 'pill-closed')
                }
              >
                {s.status}
              </span>
            </div>
          ))
        )}
      </div>

      {viewing && <SuggestionModal item={viewing} onClose={() => setViewing(null)} onSaved={load} />}
    </div>
  );
}

function SuggestionModal({ item, onClose, onSaved }) {
  const [status, setStatus] = useState(item.status);
  const [response, setResponse] = useState(item.admin_response || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.put(`/admin/suggestions/${item.id}`, { status, admin_response: response });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={item.subject} onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <p className="muted">From {item.full_name || 'Unknown'}</p>
      <p style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{item.message}</p>

      <div className="field">
        <label>Status</label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="new">New</option>
          <option value="reviewed">Reviewed</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </div>
      <div className="field">
        <label>Internal Response (optional)</label>
        <textarea rows={3} value={response} onChange={(e) => setResponse(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
