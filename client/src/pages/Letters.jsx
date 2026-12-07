import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

const EMPTY_FORM = { subject: '', recipient: '', body: '', signatory: 'secretary', letter_date: new Date().toISOString().slice(0, 10) };

export default function Letters() {
  const [letters, setLetters] = useState(null);
  const [editing, setEditing] = useState(null); // null = list, 'new' = new form, id = editing
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/letters')
      .then((d) => setLetters(d.letters))
      .catch((e) => setError(e.message));
  }

  function startNew() {
    setForm(EMPTY_FORM);
    setEditing('new');
    setError('');
    setSuccess('');
  }

  function startEdit(letter) {
    setForm({
      subject: letter.subject,
      recipient: letter.recipient || '',
      body: letter.body,
      signatory: letter.signatory,
      letter_date: letter.letter_date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    });
    setEditing(letter.id);
    setError('');
    setSuccess('');
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing === 'new') {
        await api.post('/letters', form);
      } else {
        await api.put(`/letters/${editing}`, form);
      }
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function finalize(id) {
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/letters/${id}/finalize`, {});
      setSuccess(`Finalized as ${res.reference_no}`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!letters) return <Loading />;

  if (editing) {
    return (
      <div>
        <button className="btn btn-outline btn-sm" style={{ marginBottom: 14 }} onClick={() => setEditing(null)}>
          ← Back
        </button>
        <div className="page-title">{editing === 'new' ? 'New Letter' : 'Edit Letter'}</div>
        {error && <div className="alert alert-error">{error}</div>}

        <div className="card">
          <form onSubmit={save}>
            <div className="field">
              <label>Subject</label>
              <input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} required />
            </div>
            <div className="field">
              <label>Recipient</label>
              <input value={form.recipient} onChange={(e) => setForm((f) => ({ ...f, recipient: e.target.value }))} />
            </div>
            <div className="field">
              <label>Letter Date</label>
              <input type="date" value={form.letter_date} onChange={(e) => setForm((f) => ({ ...f, letter_date: e.target.value }))} />
            </div>
            <div className="field">
              <label>Signatory</label>
              <select value={form.signatory} onChange={(e) => setForm((f) => ({ ...f, signatory: e.target.value }))}>
                <option value="secretary">Secretary</option>
                <option value="president">President</option>
              </select>
            </div>
            <div className="field">
              <label>Body</label>
              <textarea rows={8} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} required />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>
              Save Draft
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div className="page-title" style={{ margin: 0 }}>
          Letters
        </div>
        <button className="btn btn-sm btn-primary" onClick={startNew}>
          + New
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        {letters.length === 0 ? (
          <div className="empty-state">No letters yet.</div>
        ) : (
          letters.map((l) => (
            <div className="list-row" key={l.id} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{l.subject}</div>
                <div className="muted">
                  {l.reference_no ? `${l.reference_no} · ` : ''}
                  {l.author_name} · {new Date(l.letter_date).toLocaleDateString()}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexDirection: 'column', alignItems: 'flex-end' }}>
                <span className={'badge-pill ' + (l.status === 'finalized' ? 'pill-voted' : 'pill-pending')}>{l.status}</span>
                {l.status === 'draft' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-sm btn-outline" onClick={() => startEdit(l)}>
                      Edit
                    </button>
                    <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => finalize(l.id)}>
                      Finalize
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
