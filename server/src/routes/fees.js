import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { memberFeeSummary, memberFeeHistory } from '../utils/kitc.js';

const router = Router();

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const summary = await memberFeeSummary(pool, req.member.id);
    const history = await memberFeeHistory(pool, req.member.id);
    res.json({ summary, history });
  } catch (err) {
    next(err);
  }
});

export default router;
