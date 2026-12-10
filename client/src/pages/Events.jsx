import { useEffect, useState } from 'react';
import api from '../api/client.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';

export default function Events() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [givingFeedback, setGivingFeedback] = useState(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api
      .get('/events')
      .then((d) => setData(d.events))
      .catch((e) => setError(e.message));
  }

  async function rsvp(eventId, action) {
    setBusyId(eventId);
    setError('');
    try {
      await api.post(`/events/${eventId}/rsvp`, { action });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading skeleton label="Loading events…" />;

  return (
    <div>
      <div className="page-title">Events</div>
      {error && <div className="alert alert-error">{error}</div>}

      {data.length === 0 && <div className="empty-state">No events scheduled.</div>}

      {data.map((ev) => (
        <div className="card" key={ev.id}>
          <div className="row-between">
            <h3 style={{ margin: 0 }}>{ev.title}</h3>
            {ev.status === 'cancelled' && <span className="badge-pill pill-closed">Cancelled</span>}
          </div>
          <p className="muted" style={{ margin: '6px 0' }}>
            {new Date(ev.starts_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            {ev.category_name ? ` · ${ev.category_name}` : ''}
            {ev.location ? ` · ${ev.location}` : ev.event_type !== 'physical' ? ` · ${ev.event_type === 'hybrid' ? 'Hybrid' : 'Online'}` : ''}
          </p>
          {ev.description && <p style={{ fontSize: 13.5, margin: '0 0 10px' }}>{ev.description}</p>}
          {ev.fee_amount != null && <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>Registration fee: ₹{Number(ev.fee_amount).toFixed(2)}</p>}
          {ev.registration_deadline && !ev.registration_closed && (
            <p className="muted" style={{ margin: '0 0 8px', fontSize: 12 }}>
              Register by {new Date(ev.registration_deadline).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          )}

          {ev.checked_in ? (
            <span className="badge-pill pill-voted">✅ Checked in</span>
          ) : ev.status === 'published' ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {ev.my_status === 'going' && <span className="badge-pill pill-open">You're going</span>}
              {ev.my_status === 'pending' && <span className="badge-pill pill-pending">Registration pending approval</span>}
              {ev.my_status === 'waitlisted' && <span className="badge-pill pill-pending">Waitlisted</span>}
              {ev.my_status === 'rejected' && <span className="badge-pill pill-lapsed">Registration not approved</span>}
              {!ev.my_status && !ev.registration_closed && (
                <button className="btn btn-sm btn-primary" disabled={busyId === ev.id} onClick={() => rsvp(ev.id, 'going')}>
                  {ev.counts.full ? 'Join Waitlist' : "I'm Going"}
                </button>
              )}
              {!ev.my_status && ev.registration_closed && <span className="muted">Registration closed</span>}
              {ev.my_status && !['cancelled', 'rejected'].includes(ev.my_status) && (
                <button className="btn btn-sm btn-outline" disabled={busyId === ev.id} onClick={() => rsvp(ev.id, 'cancel')}>
                  Cancel RSVP
                </button>
              )}
              <span className="muted">
                {ev.counts.going}
                {ev.capacity ? `/${ev.capacity}` : ''} going
              </span>
            </div>
          ) : null}

          {ev.event_ended && ev.my_status === 'going' && !ev.feedback_given && (
            <button className="btn btn-sm btn-outline" style={{ marginTop: 10 }} onClick={() => setGivingFeedback(ev.id)}>
              Leave Feedback
            </button>
          )}
          {ev.event_ended && ev.feedback_given && (
            <div style={{ marginTop: 10 }}>
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Your feedback: {ev.my_feedback?.rating}/5
                {ev.my_feedback?.comment ? ` — “${ev.my_feedback.comment}”` : ''}
              </p>
              <button className="btn btn-sm btn-outline" style={{ marginTop: 8 }} onClick={() => setGivingFeedback(ev.id)}>
                Edit Feedback
              </button>
            </div>
          )}
        </div>
      ))}

      {givingFeedback && (
        <FeedbackModal
          eventId={givingFeedback}
          onClose={() => setGivingFeedback(null)}
          onDone={() => {
            setGivingFeedback(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function FeedbackModal({ eventId, onClose, onDone }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Start from what the member already sent, so editing shows their old words.
  useEffect(() => {
    api
      .get('/events')
      .then((d) => {
        const ev = d.events.find((e) => e.id === eventId);
        if (ev?.my_feedback) {
          setRating(ev.my_feedback.rating || 5);
          setComment(ev.my_feedback.comment || '');
        }
      })
      .catch(() => {});
  }, [eventId]);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/events/${eventId}/feedback`, { rating, comment });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Event Feedback" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <p className="muted" style={{ marginTop: 0 }}>
        Your answers are saved, so you can change them later.
      </p>
      <div className="field">
        <label>Rating</label>
        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={'btn btn-sm ' + (rating >= n ? 'btn-primary' : 'btn-outline')}
              onClick={() => setRating(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Comments (optional)</label>
        <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={submit}>
        {busy ? 'Submitting…' : 'Submit Feedback'}
      </button>
    </Modal>
  );
}
