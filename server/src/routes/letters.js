import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { pool } from '../db.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import {
  letterList,
  letterGet,
  createLetter,
  updateLetter,
  finalizeLetter,
  officerSignature,
  setOfficerSignature,
} from '../utils/kitc.js';

const router = Router();

const BRANDING_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'uploads', 'branding')
  : path.resolve(process.cwd(), '../server-uploads/branding');
fs.mkdirSync(BRANDING_DIR, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: BRANDING_DIR,
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.mimetype] || 'jpg';
      cb(null, crypto.randomBytes(16).toString('hex') + '.' + ext);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

router.get('/', requireLogin, requireRole(['secretary', 'co_secretary', 'president', 'admin']), async (req, res, next) => {
  try {
    res.json({ letters: await letterList(pool) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireLogin, requireRole(['secretary', 'co_secretary', 'president', 'admin']), async (req, res, next) => {
  try {
    const letter = await letterGet(pool, Number(req.params.id));
    if (!letter) return res.status(404).json({ error: 'Letter not found.' });
    res.json({ letter });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireLogin, requireRole(['secretary', 'co_secretary', 'admin']), async (req, res, next) => {
  try {
    const { subject, recipient, body, signatory, letter_date } = req.body || {};
    if (!String(subject || '').trim() || !String(body || '').trim()) {
      return res.status(400).json({ error: 'Subject and message body are required.' });
    }
    const id = await createLetter(
      pool,
      subject.trim(),
      recipient?.trim() || null,
      body.trim(),
      signatory,
      letter_date || new Date().toISOString().slice(0, 10),
      req.member.id
    );
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireLogin, requireRole(['secretary', 'co_secretary', 'admin']), async (req, res, next) => {
  try {
    const { subject, recipient, body, signatory, letter_date } = req.body || {};
    if (!String(subject || '').trim() || !String(body || '').trim()) {
      return res.status(400).json({ error: 'Subject and message body are required.' });
    }
    const ok = await updateLetter(
      pool,
      Number(req.params.id),
      subject.trim(),
      recipient?.trim() || null,
      body.trim(),
      signatory,
      letter_date || new Date().toISOString().slice(0, 10)
    );
    if (!ok) return res.status(409).json({ error: "That letter has already been finalized and can't be edited." });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/finalize', requireLogin, requireRole(['secretary', 'co_secretary', 'admin']), async (req, res, next) => {
  try {
    const refNo = await finalizeLetter(pool, Number(req.params.id));
    if (!refNo) return res.status(409).json({ error: 'This letter cannot be finalized (already finalized or missing).' });
    res.json({ ok: true, reference_no: refNo });
  } catch (err) {
    next(err);
  }
});

// ---- Officer signatures ----
router.get('/signatures/:role', requireLogin, requireRole(['president', 'secretary', 'co_secretary', 'admin']), async (req, res, next) => {
  try {
    const sig = await officerSignature(pool, req.params.role);
    res.json({ signature: sig });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/signatures/:role',
  requireLogin,
  requireRole(['president', 'secretary', 'co_secretary', 'admin']),
  upload.single('signature'),
  async (req, res, next) => {
    try {
      const role = req.params.role;
      const isAdmin = req.member.roles.includes('admin');
      const editableRoles = isAdmin ? ['president', 'secretary'] : req.member.roles.filter((r) => ['president', 'secretary'].includes(r));
      if (!editableRoles.includes(role)) {
        return res.status(403).json({ error: 'You can only manage your own signature.' });
      }
      if (!req.file) return res.status(400).json({ error: 'Please choose an image to upload.' });

      const existing = await officerSignature(pool, role);
      if (existing?.image_path) {
        try {
          fs.unlinkSync(path.join(BRANDING_DIR, existing.image_path));
        } catch {
          /* ignore */
        }
      }
      await setOfficerSignature(pool, role, req.member.id, req.file.filename, req.member.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
