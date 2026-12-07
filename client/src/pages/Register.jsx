import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/client.js';

const LIST_FIELDS = { academic_level: 'class', semester: 'semester', section: 'section', primary_interest: 'skill' };

export default function Register() {
  const navigate = useNavigate();
  const [fields, setFields] = useState({});
  const [choices, setChoices] = useState({});
  const [conduct, setConduct] = useState(null);
  const [conductRead, setConductRead] = useState(false);
  const [agreeChecked, setAgreeChecked] = useState(false);
  const conductBoxRef = useRef(null);
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    password: '',
    confirm_password: '',
    email: '',
    phone: '',
    academic_level: '',
    semester: '',
    section: '',
    primary_interest: '',
    assigned_track: '',
    recruited_by: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/auth/profile-fields').then((d) => setFields(d.fields));
    Promise.all(
      Object.entries(LIST_FIELDS).map(([key, listType]) =>
        api.get(`/auth/profile-options/${listType}`).then((d) => [key, d.choices])
      )
    ).then((pairs) => setChoices(Object.fromEntries(pairs)));
    api.get('/conduct').then((d) => setConduct(d.code_of_conduct));
  }, []);

  // If the conduct text is short enough to fit without scrolling, there's
  // nothing to scroll to — don't leave the checkbox stuck disabled forever.
  // Uses useLayoutEffect + a ResizeObserver (not just a one-shot effect)
  // because the box's real height can settle after the initial paint —
  // fonts finishing loading, the browser's own reflow — and a single
  // useEffect measurement can catch it mid-layout and get it wrong.
  useLayoutEffect(() => {
    if (!conduct) return;
    const el = conductBoxRef.current;
    if (!el) return;

    const check = () => {
      if (el.scrollHeight <= el.clientHeight + 4) {
        setConductRead(true);
      }
    };
    check();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(check);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [conduct]);

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function onConductScroll(e) {
    const el = e.target;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 10) {
      setConductRead(true);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!agreeChecked) {
      setError('Please read and agree to the Code of Conduct before applying.');
      return;
    }
    setBusy(true);
    try {
      const data = await api.post('/auth/register', { ...form, agree_conduct: true });
      setSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="brand-badge-lg">✅</div>
          <h1>Application submitted</h1>
          <p className="sub">{success.message}</p>
          <button className="btn btn-primary btn-block" onClick={() => navigate('/login')}>
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand-badge-lg">
          <img src="/logo.png" alt="IT Core" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>
        <h1>Apply for membership</h1>
        <p className="sub">Fill in your details — an admin will review your application.</p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label>Full Name</label>
            <input value={form.full_name} onChange={(e) => update('full_name', e.target.value)} required />
          </div>
          <div className="field">
            <label>Username</label>
            <input value={form.username} onChange={(e) => update('username', e.target.value)} required />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={form.password} onChange={(e) => update('password', e.target.value)} required minLength={6} />
          </div>
          <div className="field">
            <label>Confirm Password</label>
            <input
              type="password"
              value={form.confirm_password}
              onChange={(e) => update('confirm_password', e.target.value)}
              required
              minLength={6}
            />
          </div>

          {Object.entries(fields).map(([key, label]) =>
            LIST_FIELDS[key] ? (
              <div className="field" key={key}>
                <label>{label}</label>
                <select value={form[key]} onChange={(e) => update(key, e.target.value)}>
                  <option value="">Select…</option>
                  {(choices[key] || []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="field" key={key}>
                <label>{label}</label>
                <input value={form[key]} onChange={(e) => update(key, e.target.value)} />
              </div>
            )
          )}

          <div className="field">
            <label>Recruited / Referred By (optional)</label>
            <input value={form.recruited_by} onChange={(e) => update('recruited_by', e.target.value)} placeholder="Name of the officer/member who invited you" />
          </div>

          <div className="section-title" style={{ marginTop: 4 }}>
            Code of Conduct
          </div>
          <div
            ref={conductBoxRef}
            onScroll={onConductScroll}
            style={{
              maxHeight: 160,
              overflowY: 'auto',
              border: '1px solid var(--line)',
              borderRadius: 10,
              padding: 12,
              fontSize: 13,
              lineHeight: 1.6,
              background: 'var(--bg)',
              marginBottom: 10,
              whiteSpace: 'pre-wrap',
            }}
          >
            {conduct ? conduct.content : 'Loading…'}
          </div>
          {conduct && !conductRead && (
            <div className="row-between" style={{ marginTop: -6, marginBottom: 10 }}>
              <p className="field-hint" style={{ margin: 0 }}>
                Scroll to the bottom to continue.
              </p>
              <button
                type="button"
                onClick={() => setConductRead(true)}
                style={{ background: 'none', border: 'none', color: 'var(--teal-700)', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                I've read it all
              </button>
            </div>
          )}

          <label className="candidate-option" style={{ padding: 10, opacity: conductRead ? 1 : 0.5 }}>
            <input
              type="checkbox"
              checked={agreeChecked}
              disabled={!conductRead}
              onChange={(e) => setAgreeChecked(e.target.checked)}
            />
            I have read and agree to the Code of Conduct
          </label>

          <button className="btn btn-primary btn-block" disabled={busy || !agreeChecked} style={{ marginTop: 14 }}>
            {busy ? 'Submitting…' : 'Submit Application'}
          </button>
        </form>

        <div className="auth-switch">
          Already a member? <Link to="/login">Log in</Link>
        </div>
      </div>
    </div>
  );
}
