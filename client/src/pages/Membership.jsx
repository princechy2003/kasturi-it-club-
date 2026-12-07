import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';

const STATUS_LABEL = { active: 'Active', grace: 'Grace Period', lapsed: 'Lapsed' };
const STATUS_PILL = { active: 'pill-open', grace: 'pill-pending', lapsed: 'pill-lapsed' };

export default function Membership() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/kitc/membership')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;

  const m = data.membership;

  return (
    <div>
      <div className="page-title">My Membership</div>

      {!m?.membership_type_id ? (
        <div className="card">
          <p className="muted">No membership type has been assigned to your account yet. Contact an admin.</p>
        </div>
      ) : (
        <div className="card" style={{ textAlign: 'center' }}>
          <span className={'badge-pill ' + (STATUS_PILL[m.membership_status] || 'pill-pending')}>
            {STATUS_LABEL[m.membership_status] || m.membership_status}
          </span>
          <h3 style={{ margin: '10px 0 2px' }}>{m.type_name}</h3>
          <p className="muted" style={{ margin: 0 }}>
            {m.membership_start_date} &rarr; {m.membership_expiry_date}
          </p>
          {m.membership_status === 'grace' && (
            <p className="alert alert-error" style={{ marginTop: 12 }}>
              Your membership has expired and is in its grace period — renew soon to avoid becoming lapsed.
            </p>
          )}
          {m.membership_status === 'lapsed' && (
            <p className="alert alert-error" style={{ marginTop: 12 }}>
              Your membership has lapsed. Contact an officer to renew.
            </p>
          )}
          {m.renewal_fee_amount != null && (
            <p className="muted" style={{ marginTop: 12 }}>
              Renewal fee: ₹{Number(m.renewal_fee_amount).toFixed(2)}
            </p>
          )}
        </div>
      )}

      {data.history.length > 0 && (
        <>
          <div className="section-title">Renewal History</div>
          <div className="card">
            {data.history.map((h) => (
              <div className="list-row" key={h.id}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{h.type_name}</div>
                  <div className="muted">
                    {h.period_start} &rarr; {h.period_end}
                  </div>
                  {h.note && <div className="muted" style={{ fontSize: 12 }}>{h.note}</div>}
                </div>
                {h.fee_status && <span className="badge-pill pill-pending">{h.fee_status}</span>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
