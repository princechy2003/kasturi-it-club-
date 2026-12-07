import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import { applyBrandColor } from '../../utils/theme.js';

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Expands a 3-digit hex (#0f6) to 6 digits (#00ff66) — <input type="color"> requires 6. */
function to6DigitHex(hex) {
  const h = hex.replace('#', '');
  if (h.length === 6) return `#${h}`;
  return `#${h.split('').map((c) => c + c).join('')}`;
}

export default function AdminSettings() {
  const [form, setForm] = useState(null);
  const [conduct, setConduct] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [conductBusy, setConductBusy] = useState(false);
  const [conductSuccess, setConductSuccess] = useState('');

  useEffect(() => {
    api.get('/admin/settings').then((d) =>
      setForm(
        d.settings || {
          club_name: 'IT Club Platform',
          tagline: '',
          college_name: '',
          primary_color: '',
          core_meeting_link: '',
          core_meeting_schedule: '',
          max_co_leaders: 2,
        }
      )
    );
    api.get('/conduct').then((d) => setConduct(d.code_of_conduct?.content || ''));
  }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    const color = (form.primary_color || '').trim();
    if (color && !HEX_RE.test(color)) {
      setError('Primary Color must be a hex code like #0f6666.');
      return;
    }
    setBusy(true);
    try {
      await api.put('/admin/settings', { ...form, primary_color: color || null });
      // Reflect the new color immediately, without waiting for a page
      // reload — the logo badge is always solid-white behind it (see
      // .app-header .brand-badge in index.css), so it stays visible no
      // matter which color is picked here.
      if (color) applyBrandColor(color);
      setSuccess('Settings saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveConduct(e) {
    e.preventDefault();
    setConductBusy(true);
    setConductSuccess('');
    try {
      await api.put('/conduct', { content: conduct });
      setConductSuccess('Code of Conduct updated — new applicants will see this version.');
    } catch (err) {
      setError(err.message);
    } finally {
      setConductBusy(false);
    }
  }

  if (!form) return <Loading />;

  return (
    <div>
      <div className="page-title">Club Settings</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <form onSubmit={save}>
          <div className="field">
            <label>Club Name</label>
            <input value={form.club_name || ''} onChange={(e) => setForm((f) => ({ ...f, club_name: e.target.value }))} />
          </div>
          <div className="field">
            <label>Tagline</label>
            <input value={form.tagline || ''} onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))} />
          </div>
          <div className="field">
            <label>College / Institution Name</label>
            <input value={form.college_name || ''} onChange={(e) => setForm((f) => ({ ...f, college_name: e.target.value }))} />
          </div>
          <div className="field">
            <label>Primary Color (hex)</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                value={HEX_RE.test(form.primary_color || '') ? to6DigitHex(form.primary_color) : '#0f6666'}
                onChange={(e) => setForm((f) => ({ ...f, primary_color: e.target.value }))}
                style={{ width: 44, height: 44, minHeight: 44, padding: 2, flexShrink: 0, cursor: 'pointer' }}
                aria-label="Pick primary color"
              />
              <input
                style={{ flex: 1 }}
                value={form.primary_color || ''}
                onChange={(e) => setForm((f) => ({ ...f, primary_color: e.target.value }))}
                placeholder="#0f6666"
              />
            </div>
            <p className="field-hint">
              Colors the app header and primary buttons across the whole platform, for members and staff alike. The
              logo always sits on a solid white badge, so it stays visible no matter which color you pick here.
            </p>
          </div>
          <div className="field">
            <label>Core Team Meeting Schedule</label>
            <input value={form.core_meeting_schedule || ''} onChange={(e) => setForm((f) => ({ ...f, core_meeting_schedule: e.target.value }))} placeholder="e.g. Every Friday, 6:00 PM" />
          </div>
          <div className="field">
            <label>Core Team Google Meet Link</label>
            <input value={form.core_meeting_link || ''} onChange={(e) => setForm((f) => ({ ...f, core_meeting_link: e.target.value }))} placeholder="https://meet.google.com/..." />
          </div>
          <div className="field">
            <label>Max Co-Leaders per Officer Position</label>
            <input
              type="number"
              min={0}
              max={9}
              value={form.max_co_leaders ?? 2}
              onChange={(e) => setForm((f) => ({ ...f, max_co_leaders: e.target.value }))}
            />
            <p className="field-hint">
              How many co-leaders the Vice President, Treasurer, General Secretary, and PR Head can each have (managed
              in Admin → Officers). The President position doesn't use co-leaders.
            </p>
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            Save Settings
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Code of Conduct</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          Shown to every applicant before they can submit a membership application.
        </p>
        {conductSuccess && <div className="alert alert-success">{conductSuccess}</div>}
        <form onSubmit={saveConduct}>
          <textarea rows={8} value={conduct} onChange={(e) => setConduct(e.target.value)} />
          <button className="btn btn-primary btn-block" disabled={conductBusy} style={{ marginTop: 10 }}>
            Update Code of Conduct
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Logo</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          The app logo is a static file. To change it, replace{' '}
          <code>client/public/logo.png</code> with your new logo (same filename) and rebuild the frontend.
        </p>
      </div>
    </div>
  );
}
