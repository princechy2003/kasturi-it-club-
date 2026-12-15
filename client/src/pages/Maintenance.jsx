import { useState } from 'react';
import api from '../api/client.js';
import Login from './Login.jsx';
import { normalizePreviewCode } from '../utils/previewCode.js';

export default function Maintenance({ site, onUnlocked }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showLogin, setShowLogin] = useState(false);

  async function unlock(e) {
    e.preventDefault();
    const normalized = normalizePreviewCode(code);
    if (!normalized) {
      setError('Enter the preview code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // The server also compares without letter case. Sending the
      // lowercase form keeps both sides the same.
      await api.post('/settings/preview', { code: normalized });
      await onUnlocked();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (showLogin) {
    return (
      <div>
        <div style={{ position: 'fixed', top: 14, left: '50%', transform: 'translateX(-50%)', zIndex: 5 }}>
          <button className="btn btn-sm btn-outline" style={{ background: '#fff' }} onClick={() => setShowLogin(false)}>
            ← Back to launch page
          </button>
        </div>
        <Login />
      </div>
    );
  }

  const title = site?.maintenance?.title || 'We are launching soon';
  const message =
    site?.maintenance?.message || 'The IT Core platform is getting ready. Please check back in a little while.';

  return (
    <div className="maint-wrap">
      <div className="maint-glow maint-glow-a" />
      <div className="maint-glow maint-glow-b" />
      <div className="maint-card">
        <div className="maint-badge">
          <img src="/logo.png" alt={site?.club_name || 'IT Core'} />
        </div>
        <span className="maint-pill">
          <span className="maint-dot" /> Launching soon
        </span>
        <h1 className="maint-title">{title}</h1>
        <p className="maint-msg">{message}</p>

        {site?.maintenance?.preview_enabled && (
          <form className="maint-preview" onSubmit={unlock}>
            <label htmlFor="maint-code">Have a preview code?</label>
            <div className="maint-preview-row">
              <input
                id="maint-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter preview code"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
              />
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Checking…' : 'Unlock'}
              </button>
            </div>
            <div className="maint-hint">Upper or lower case both work.</div>
            {error && <div className="alert alert-error maint-alert">{error}</div>}
          </form>
        )}

        <div className="maint-foot">
          <span>
            {site?.club_name || 'IT Core'}
            {site?.tagline ? ` · ${site.tagline}` : ''}
          </span>
          <button type="button" className="maint-link" onClick={() => setShowLogin(true)}>
            Staff sign in
          </button>
        </div>
      </div>
    </div>
  );
}
