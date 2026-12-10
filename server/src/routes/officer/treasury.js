import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
const VIEW_ROLES = ['treasurer', 'co_treasurer', 'president', 'vice_president', 'co_vice_president', 'admin'];
const EDIT_ROLES = ['treasurer', 'co_treasurer', 'admin'];

router.use(requireLogin, requireRole(VIEW_ROLES));

router.get('/summary', async (req, res, next) => {
  try {
    const [[{ totalPaid }]] = await pool.query("SELECT COALESCE(SUM(amount),0) AS totalPaid FROM member_fees WHERE status = 'paid'");
    const [[{ totalPending }]] = await pool.query("SELECT COALESCE(SUM(amount),0) AS totalPending FROM member_fees WHERE status = 'pending'");
    const [[{ totalExpenses }]] = await pool.query('SELECT COALESCE(SUM(amount),0) AS totalExpenses FROM club_expenses');

    const [byCategory] = await pool.query(
      'SELECT category, COALESCE(SUM(amount),0) AS total FROM club_expenses GROUP BY category ORDER BY total DESC'
    );

    const income = Number(totalPaid);
    const expenses = Number(totalExpenses);

    res.json({
      income_paid: income,
      income_pending: Number(totalPending),
      expenses_total: expenses,
      net_balance: income - expenses,
      expenses_by_category: byCategory.map((c) => ({ category: c.category, total: Number(c.total) })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/expenses', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT e.*, p.full_name AS recorded_by_name FROM club_expenses e
       LEFT JOIN user_profiles p ON p.user_id = e.recorded_by
       ORDER BY e.expense_date DESC, e.created_at DESC LIMIT 300`
    );
    res.json({ expenses: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/expenses', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    const { category, description, amount, expense_date } = req.body || {};
    if (!String(category || '').trim() || !amount || !expense_date) {
      return res.status(400).json({ error: 'Category, amount, and date are required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO club_expenses (category, description, amount, expense_date, recorded_by) VALUES (?, ?, ?, ?, ?)',
      [category.trim(), description || null, Number(amount), expense_date, req.member.id]
    );
    logAudit({
      req,
      action: 'expense.create',
      entityType: 'club_expense',
      entityId: result.insertId,
      details: { category: category.trim(), amount: Number(amount) },
    });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/expenses/:id', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    const { category, description, amount, expense_date } = req.body || {};
    await pool.query('UPDATE club_expenses SET category=?, description=?, amount=?, expense_date=? WHERE id=?', [
      category?.trim(),
      description || null,
      Number(amount),
      expense_date,
      Number(req.params.id),
    ]);
    logAudit({
      req,
      action: 'expense.edit',
      entityType: 'club_expense',
      entityId: Number(req.params.id),
      details: { category: category?.trim() || null, amount: Number(amount) },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/expenses/:id', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    await pool.query('DELETE FROM club_expenses WHERE id = ?', [Number(req.params.id)]);
    logAudit({ req, action: 'expense.delete', entityType: 'club_expense', entityId: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
