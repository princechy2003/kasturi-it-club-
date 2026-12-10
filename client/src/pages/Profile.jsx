import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../api/client.js';
import { roleLabel } from '../utils/roleLabels.js';

const LIST_FIELDS = { academic_level: 'class', semester: 'semester', section: 'section', primary_interest: 'skill' };

export default function Profile() {
  const { member, setMember, logout } = useAuth();
  const [fields, setFields] = useState({});
  const [choices, setChoices] = useState({});
  const [form, setForm] = useState({
    email: member.email || '',
    phone: member.phone || '',
    academic_level: member.academic_level || '',
    semester: member.semester || '',
    section: member.section || '',
    primary_interest: member.primary_interest || '',
    assigned_track: member.assigned_track || '',
    bio: member.bio || '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/auth/profile-fields').then((d) => setFields(d.fields));
    Promise.all(
      Object.entries(LIST_FIELDS).map(([key, listType]) =>
        api.get(`/auth/profile-options/${listType}`).then((d) => [key, d.choices])
      )
    ).then((pairs) => setChoices(Object.fromEntries(pairs)));
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v ?? ''));
      if (photoFile) fd.append('photo', photoFile);
      const res = await api.put('/auth/profile', fd, { isForm: true });
      setMember(res.member);
      setSuccess('Profile updated.');
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const initials = (member.full_name || '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (!editing) {
    return (
      <div>
        <div className="page-title">Profile</div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div className="avatar" style={{ width: 72, height: 72, fontSize: 26, margin: '0 auto 10px' }}>
            {member.photo_path ? <img src={`/uploads/candidates/${member.photo_path}`} alt="" /> : initials}
          </div>
          <h3 style={{ margin: '0 0 2px' }}>{member.full_name}</h3>
          <p className="muted" style={{ margin: 0 }}>
            {member.member_id}
          </p>
          <div style={{ marginTop: 10 }}>
            {member.roles.map((r) => (
              <span key={r} className="badge-pill pill-voted" style={{ marginRight: 4 }}>
                {roleLabel(r)}
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          {Object.entries(fields).map(([key, label]) => (
            <div className="list-row" key={key}>
              <div className="muted" style={{ flex: 1 }}>
                {label}
              </div>
              <div style={{ fontWeight: 600 }}>{member[key] || '—'}</div>
            </div>
          ))}
        </div>

        {member.bio && (
          <div className="card">
            <h3>Bio</h3>
            <p style={{ fontSize: 14 }}>{member.bio}</p>
          </div>
        )}

        <button className="btn btn-primary btn-block" onClick={() => setEditing(true)}>
          Edit Profile
        </button>
        <div style={{ height: 10 }} />
        <Link to="/profile/password" className="btn btn-outline btn-block">
          Change Password
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="page-title">Edit Profile</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <form onSubmit={save}>
          <div className="field">
            <label>Photo</label>
            <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files[0])} />
          </div>

          {Object.entries(fields).map(([key, label]) =>
            LIST_FIELDS[key] ? (
              <div className="field" key={key}>
                <label>{label}</label>
                <select value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}>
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
                <input value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
              </div>
            )
          )}

          <div className="field">
            <label>Bio</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))} />
          </div>

          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
          <div style={{ height: 10 }} />
          <button type="button" className="btn btn-outline btn-block" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      </div>
    </div>
  );
}
