import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

export default function Suggestions() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({ subject: '', message: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/announcements/suggestions')
      .then((d) => setData(d.suggestions))
      .catch((e) => setError(e.message));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/announcements/suggestions', form);
      setSuccess(res.message);
      setForm({ subject: '', message: '' });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Loading />;

  return (
    <div>
      <div className="page-title">Suggestions</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <form onSubmit={submit}>
          <div className="field">
            <label>Subject</label>
            <input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} required />
          </div>
          <div className="field">
            <label>Your Suggestion</label>
            <textarea rows={4} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} required />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            Send to Admins
          </button>
        </form>
      </div>

      <div className="section-title">My Suggestions</div>
      <div className="card">
        {data.length === 0 ? (
          <div className="empty-state">You haven't sent any suggestions yet.</div>
        ) : (
          data.map((s) => (
            <div className="list-row" key={s.id} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{s.subject}</div>
                <div className="muted">{new Date(s.created_at).toLocaleDateString()}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
