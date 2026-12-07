import { useEffect, useState } from 'react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';

const PAGE_SIZE = 50;

export default function AdminAuditLogs() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function load() {
    setData(null);
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
    if (actionFilter) params.set('action', actionFilter);
    api
      .get(`/admin/audit-logs?${params.toString()}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }

  function onSearch(e) {
    e.preventDefault();
    setPage(1);
    load();
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>;

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <div className="page-title">Audit Logs</div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        A record of sensitive actions taken across the platform — member changes, role changes, logins, password resets, and more.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      <form onSubmit={onSearch} className="card" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          placeholder="Filter by action (e.g. member.role_change)"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          style={{ flex: 1 }}
        />
        <button className="btn btn-primary" type="submit">Filter</button>
      </form>

      {!data ? (
        <Loading />
      ) : (
        <div className="card">
          {data.logs.length === 0 ? (
            <div className="empty-state">No audit log entries yet.</div>
          ) : (
            data.logs.map((log) => (
              <div className="list-row" key={log.id} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{log.action}</span>
                  <span className="muted" style={{ fontSize: 12 }}>{new Date(log.created_at).toLocaleString()}</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {log.actor_name ? `${log.actor_name} (${log.actor_member_id})` : `User #${log.user_id ?? '—'}`}
                  {log.actor_role ? ` · ${log.actor_role}` : ''}
                  {log.entity_type ? ` · ${log.entity_type}${log.entity_id ? ` #${log.entity_id}` : ''}` : ''}
                </div>
                {log.details && (
                  <pre
                    style={{
                      fontSize: 12,
                      background: '#f6f6f4',
                      padding: 8,
                      borderRadius: 6,
                      width: '100%',
                      minWidth: 0,
                      maxWidth: '100%',
                      boxSizing: 'border-box',
                      overflowX: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {JSON.stringify(log.details, null, 2)}
                  </pre>
                )}
              </div>
            ))
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <button className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span className="muted" style={{ fontSize: 13 }}>
              Page {page} of {totalPages} ({data.total} total)
            </span>
            <button className="btn" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
