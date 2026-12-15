import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import { normalizePreviewCode } from '../../utils/previewCode.js';

export default function AdminLaunch() {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .get('/admin/launch')
      .then((d) => {
        const next = {
          maintenance_mode: !!d.maintenance_mode,
          maintenance_title: d.maintenance_title || '',
          maintenance_message: d.maintenance_message || '',
          preview_code: d.preview_code || '',
        };
        setForm(next);
        setSaved(next);
      })
      .catch((e) => setError(e.message));
  }, []);

  async function save() {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.put('/admin/launch', form);
      setSaved({ ...form });
      setSuccess(
        form.maintenance_mode
          ? 'Saved. Visitors now see the launch page.'
          : 'Saved. The site is live for everyone.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!form?.preview_code) return;
    try {
      await navigator.clipboard.writeText(form.preview_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Could not copy. Select the code and copy it by hand.');
    }
  }

  if (!form) return <Loading />;

  const previewReady = !!normalizePreviewCode(form.preview_code);
  const modeChanged = !!saved && saved.maintenance_mode !== form.maintenance_mode;
  const unsaved =
    !!saved &&
    (modeChanged ||
      saved.maintenance_title !== form.maintenance_title ||
      saved.maintenance_message !== form.maintenance_message ||
      saved.preview_code !== form.preview_code);

  return (
    <div>
      <div className="page-title">Launch Page</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className={'launch-hero' + (form.maintenance_mode ? ' launch-hero-on' : ' launch-hero-live')}>
        <div className="launch-hero-copy">
          <span className="launch-kicker">Website Launch</span>
          <h2>{form.maintenance_mode ? 'The launch page is live' : 'The site is live for everyone'}</h2>
          <p>
            {form.maintenance_mode
              ? 'Visitors see your launch page instead of the app. People with the preview code can look around the site while it is closed.'
              : 'Maintenance mode is off. Every visitor can open the site as usual.'}
          </p>
          <div className="launch-state">
            <span className="launch-state-dot" />
            {form.maintenance_mode ? 'Maintenance mode ON' : 'Maintenance mode OFF'}
          </div>
        </div>
        <label className="launch-switch" title="Turn maintenance mode on or off">
          <input
            type="checkbox"
            checked={form.maintenance_mode}
            onChange={(e) => setForm((f) => ({ ...f, maintenance_mode: e.target.checked }))}
          />
          <span className="launch-switch-track">
            <span className="launch-switch-thumb" />
          </span>
        </label>
      </div>

      <div className="launch-grid">
        <div className="card launch-card">
          <h3>Launch page text</h3>
          <p className="muted">What visitors read while maintenance mode is on.</p>
          <div className="field">
            <label>Title</label>
            <input
              value={form.maintenance_title}
              onChange={(e) => setForm((f) => ({ ...f, maintenance_title: e.target.value }))}
              placeholder="We are launching soon"
            />
          </div>
          <div className="field">
            <label>Message</label>
            <textarea
              rows={4}
              value={form.maintenance_message}
              onChange={(e) => setForm((f) => ({ ...f, maintenance_message: e.target.value }))}
              placeholder="The IT Core platform is getting ready. Please check back soon."
            />
          </div>
        </div>

        <div className="card launch-card">
          <h3>Preview mode</h3>
          <p className="muted">People with the preview code can open the site while maintenance mode is on.</p>
          <div className="field">
            <label>Preview code</label>
            <div className="launch-code-row">
              <input
                type={showCode ? 'text' : 'password'}
                value={form.preview_code}
                onChange={(e) => setForm((f) => ({ ...f, preview_code: e.target.value }))}
                placeholder="e.g. launch2026"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
              />
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setShowCode((v) => !v)}>
                {showCode ? 'Hide' : 'Show'}
              </button>
              <button type="button" className="btn btn-sm btn-outline" onClick={copyCode} disabled={!previewReady}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="field-hint">
              Letter case does not matter. A code saved as <strong>launch2026</strong> also works as{' '}
              <strong>LAUNCH2026</strong>.
            </p>
          </div>
          <div className={'launch-preview-status' + (previewReady ? ' ready' : '')}>
            {previewReady
              ? 'Preview mode is ready. The code works in any letter case.'
              : 'Add a preview code, then save, to turn preview mode on.'}
          </div>
        </div>
      </div>

      <div className="launch-actions">
        <button className="btn btn-primary" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save Launch Settings'}
        </button>
        {unsaved && (
          <span className="muted" style={{ fontSize: 13 }}>
            {modeChanged
              ? `Unsaved changes. Maintenance mode will be ${form.maintenance_mode ? 'ON' : 'OFF'} after you save.`
              : 'Unsaved changes. Save to apply them.'}
          </span>
        )}
      </div>
    </div>
  );
}
