import { useEffect, useState } from 'react';
import { Landmark, Plus, Trash2 } from 'lucide-react';
import api from '../../api/client.js';
import Loading from '../../components/Loading.jsx';
import Modal from '../../components/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function AdminTreasury() {
  const { member } = useAuth();
  const canEdit = member.roles.includes('admin') || member.roles.includes('treasurer');
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api.get('/officer/treasury/summary').then(setSummary).catch((e) => setError(e.message));
    api.get('/officer/treasury/expenses').then((d) => setExpenses(d.expenses));
  }

  async function remove(id) {
    if (!confirm('Delete this expense record?')) return;
    await api.del(`/officer/treasury/expenses/${id}`);
    load();
  }

  if (error && !summary) return <div className="alert alert-error">{error}</div>;
  if (!summary || !expenses) return <Loading />;

  const maxCategory = Math.max(1, ...summary.expenses_by_category.map((c) => c.total));

  return (
    <div>
      <div className="admin-toolbar">
        <div className="page-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Landmark size={22} /> Treasury
        </div>
        {canEdit && (
          <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <Plus size={14} style={{ marginRight: 4 }} /> Record Expense
          </button>
        )}
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="finance-summary">
        <div className="finance-card income">
          <div className="fc-label">Income (Paid Fees)</div>
          <div className="fc-value">Rs {summary.income_paid.toLocaleString()}</div>
        </div>
        <div className="finance-card expense">
          <div className="fc-label">Expenses</div>
          <div className="fc-value">Rs {summary.expenses_total.toLocaleString()}</div>
        </div>
        <div className="finance-card balance">
          <div className="fc-label">Net Balance</div>
          <div className="fc-value">Rs {summary.net_balance.toLocaleString()}</div>
        </div>
        <div className="finance-card">
          <div className="fc-label">Pending Fees</div>
          <div className="fc-value" style={{ color: 'var(--warn)' }}>
            Rs {summary.income_pending.toLocaleString()}
          </div>
        </div>
      </div>

      {summary.expenses_by_category.length > 0 && (
        <div className="card">
          <h3>Expenses by Category</h3>
          {summary.expenses_by_category.map((c) => (
            <div className="bar-row" key={c.category}>
              <div className="bar-label">{c.category}</div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(c.total / maxCategory) * 100}%` }} />
              </div>
              <div className="bar-value">Rs {c.total.toLocaleString()}</div>
            </div>
          ))}
        </div>
      )}

      <div className="section-title">Expense Records</div>
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Recorded By</th>
                {canEdit && <th></th>}
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td>{new Date(e.expense_date).toLocaleDateString()}</td>
                  <td>{e.category}</td>
                  <td>{e.description || '—'}</td>
                  <td style={{ fontWeight: 700, color: 'var(--danger)' }}>Rs {Number(e.amount).toLocaleString()}</td>
                  <td>{e.recorded_by_name}</td>
                  {canEdit && (
                    <td>
                      <button className="icon-btn" onClick={() => remove(e.id)}>
                        <Trash2 size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {expenses.length === 0 && <div className="empty-state">No expenses recorded yet.</div>}
        </div>
      </div>

      {adding && <ExpenseModal onClose={() => setAdding(false)} onSaved={load} />}
    </div>
  );
}

function ExpenseModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ category: '', description: '', amount: '', expense_date: new Date().toISOString().slice(0, 10) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.post('/officer/treasury/expenses', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Record Expense" onClose={onClose}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="field">
        <label>Category</label>
        <input value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} placeholder="e.g. Event Supplies, Printing" />
      </div>
      <div className="field">
        <label>Amount (Rs)</label>
        <input type="number" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
      </div>
      <div className="field">
        <label>Date</label>
        <input type="date" value={form.expense_date} onChange={(e) => setForm((f) => ({ ...f, expense_date: e.target.value }))} />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        Save
      </button>
    </Modal>
  );
}
