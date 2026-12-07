import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

const MANAGEABLE = ['president', 'secretary'];

export default function Signatures() {
  const { member } = useAuth();
  const myRoles = MANAGEABLE.filter((r) => member.roles.includes(r) || member.roles.includes('admin'));
  const [role, setRole] = useState(myRoles[0] || 'secretary');
  const [signature, setSignature] = useState(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load(role);
  }, [role]);

  function load(r) {
    setSignature(null);
    api
      .get(`/letters/signatures/${r}`)
      .then((d) => setSignature(d.signature))
      .catch((e) => setError(e.message));
  }

  async function upload(e) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const fd = new FormData();
      fd.append('signature', file);
      await api.post(`/letters/signatures/${role}`, fd, { isForm: true });
      setSuccess('Signature updated.');
      setFile(null);
      load(role);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-title">My Signature</div>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {myRoles.length > 1 && (
        <div className="field">
          <label>Role</label>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {myRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="card">
        {signature === null ? (
          <Loading />
        ) : signature ? (
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <img
              src={`/uploads/branding/${signature.image_path}`}
              alt="Current signature"
              style={{ maxHeight: 100, background: '#fafafa', borderRadius: 8, padding: 8 }}
            />
          </div>
        ) : (
          <div className="empty-state">No signature uploaded yet.</div>
        )}

        <form onSubmit={upload}>
          <div className="field">
            <label>Upload New Signature (image)</label>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0])} required />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            Upload
          </button>
        </form>
      </div>
    </div>
  );
}
