import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client.js';

export default function ForgotPassword() {
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [devResetUrl, setDevResetUrl] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setDevResetUrl('');
    setBusy(true);
    try {
      const res = await api.post('/auth/forgot-password', { identifier });
      setMessage(res.message);
      if (res.dev_reset_url) setDevResetUrl(res.dev_reset_url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand-badge-lg">
          <img src="/logo.png" alt="IT Core" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>
        <h1>Forgot password</h1>
        <p className="sub">Enter your username or email and we'll send you a reset link.</p>

        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-success">{message}</div>}
        {devResetUrl && (
          <div className="alert" style={{ wordBreak: 'break-all', fontSize: 12 }}>
            Email delivery isn't configured on this server yet, so here's your dev reset link:
            <br />
            <Link to={devResetUrl.replace(window.location.origin, '')}>{devResetUrl}</Link>
          </div>
        )}

        {!message && (
          <form onSubmit={onSubmit}>
            <div className="field">
              <label>Username or Email</label>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
              />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'Sending…' : 'Send Reset Link'}
            </button>
          </form>
        )}

        <div className="auth-switch">
          <Link to="/login">Back to Log In</Link>
        </div>
      </div>
    </div>
  );
}
