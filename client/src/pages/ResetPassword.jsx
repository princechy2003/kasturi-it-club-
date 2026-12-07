import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../api/client.js';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const [form, setForm] = useState({ new_password: '', confirm_password: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/reset-password', { token, ...form });
      setSuccess(res.message);
      setTimeout(() => navigate('/login', { replace: true }), 2000);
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
        <h1>Reset password</h1>
        <p className="sub">Choose a new password for your account.</p>

        {!token && <div className="alert alert-error">This link is missing its reset token — request a new one.</div>}
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success} Redirecting to log in…</div>}

        {token && !success && (
          <form onSubmit={onSubmit}>
            <div className="field">
              <label>New Password</label>
              <input
                type="password"
                value={form.new_password}
                onChange={(e) => setForm((f) => ({ ...f, new_password: e.target.value }))}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>
            <div className="field">
              <label>Confirm New Password</label>
              <input
                type="password"
                value={form.confirm_password}
                onChange={(e) => setForm((f) => ({ ...f, confirm_password: e.target.value }))}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'Updating…' : 'Update Password'}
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
