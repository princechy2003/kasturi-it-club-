import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { invalidateMaintenanceCache } from '../../middleware/maintenance.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'president']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT maintenance_mode, maintenance_title, maintenance_message, preview_code FROM club_settings WHERE id = 1'
    );
    const s = rows[0] || {};
    res.json({
      maintenance_mode: Number(s.maintenance_mode) === 1,
      maintenance_title: s.maintenance_title || '',
      maintenance_message: s.maintenance_message || '',
      preview_code: s.preview_code || '',
    });
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const { maintenance_mode, maintenance_title, maintenance_message, preview_code } = req.body || {};
    const code = String(preview_code ?? '').trim().slice(0, 50);
    const values = [
      maintenance_mode ? 1 : 0,
      String(maintenance_title ?? '').trim().slice(0, 150) || null,
      String(maintenance_message ?? '').trim().slice(0, 1000) || null,
      code || null,
    ];
    const [result] = await pool.query(
      'UPDATE club_settings SET maintenance_mode = ?, maintenance_title = ?, maintenance_message = ?, preview_code = ? WHERE id = 1',
      values
    );
    if (!result.affectedRows) {
      await pool.query(
        'INSERT INTO club_settings (id, maintenance_mode, maintenance_title, maintenance_message, preview_code) VALUES (1, ?, ?, ?, ?)',
        values
      );
    }
    invalidateMaintenanceCache();
    logAudit({
      req,
      action: 'launch.settings_update',
      entityType: 'club_settings',
      entityId: 1,
      details: { maintenance_mode: !!maintenance_mode, preview_set: !!code },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
