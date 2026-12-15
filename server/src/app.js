import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { apiLimiter } from './middleware/security.js';
import { maintenanceGate } from './middleware/maintenance.js';

import authRoutes from './routes/auth.js';
import publicSettingsRoutes from './routes/publicSettings.js';
import dashboardRoutes from './routes/dashboard.js';
import electionsRoutes from './routes/elections.js';
import eventsRoutes from './routes/events.js';
import kitcRoutes from './routes/kitc.js';
import teamsRoutes from './routes/teams.js';
import tasksRoutes from './routes/tasks.js';
import feesRoutes from './routes/fees.js';
import announcementsRoutes from './routes/announcements.js';
import surveysRoutes from './routes/surveys.js';
import evaluateRoutes from './routes/evaluate.js';
import lettersRoutes from './routes/letters.js';
import conductRoutes from './routes/conduct.js';
import pollsRoutes from './routes/polls.js';
import notificationsRoutes from './routes/notifications.js';

import adminDashboardRoutes from './routes/admin/dashboard.js';
import adminMembersRoutes from './routes/admin/members.js';
import adminOfficersRoutes from './routes/admin/officers.js';
import adminElectionsRoutes from './routes/admin/elections.js';
import adminEventsRoutes from './routes/admin/events.js';
import adminAnnouncementsRoutes from './routes/admin/announcements.js';
import adminSuggestionsRoutes from './routes/admin/suggestions.js';
import adminBadgesRoutes from './routes/admin/badges.js';
import adminRanksRoutes from './routes/admin/ranks.js';
import adminPointsRoutes from './routes/admin/points.js';
import adminSkillsRoutes from './routes/admin/skills.js';
import adminSubgroupsRoutes from './routes/admin/subgroups.js';
import adminFeesRoutes from './routes/admin/fees.js';
import adminSurveysRoutes from './routes/admin/surveys.js';
import adminEvaluationsRoutes from './routes/admin/evaluations.js';
import adminProfileOptionsRoutes from './routes/admin/profileOptions.js';
import adminSettingsRoutes from './routes/admin/settings.js';
import adminLaunchRoutes from './routes/admin/launch.js';

import officerTreasuryRoutes from './routes/officer/treasury.js';
import officerMinutesRoutes from './routes/officer/minutes.js';
import officerRegistrationFeesRoutes from './routes/officer/registrationFees.js';
import officerDirectoryRoutes from './routes/officer/directory.js';

import adminAuditLogsRoutes from './routes/admin/auditLogs.js';
import adminMembershipRoutes from './routes/admin/membership.js';

const app = express();

// Security hardening (Phase 1). Pure middleware additions — nothing
// below this line changes how any existing route behaves for a
// legitimate request; helmet's defaults are API-safe (no CSP break
// for JSON responses) and the rate limiter's ceiling is well above
// normal app usage.
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/api', apiLimiter);
app.use('/api', maintenanceGate);

// Serve uploaded photos (candidate/member/branding images).
const uploadsRoot = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'uploads')
  : path.resolve(process.cwd(), '../server-uploads');
fs.mkdirSync(path.join(uploadsRoot, 'candidates'), { recursive: true });
fs.mkdirSync(path.join(uploadsRoot, 'branding'), { recursive: true });
app.use('/uploads/candidates', express.static(path.join(uploadsRoot, 'candidates')));
app.use('/uploads/branding', express.static(path.join(uploadsRoot, 'branding')));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/settings', publicSettingsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/elections', electionsRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/kitc', kitcRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/fees', feesRoutes);
app.use('/api/announcements', announcementsRoutes);
app.use('/api/surveys', surveysRoutes);
app.use('/api/evaluate', evaluateRoutes);
app.use('/api/letters', lettersRoutes);
app.use('/api/conduct', conductRoutes);
app.use('/api/polls', pollsRoutes);
app.use('/api/notifications', notificationsRoutes);

app.use('/api/admin/dashboard', adminDashboardRoutes);
app.use('/api/admin/members', adminMembersRoutes);
app.use('/api/admin/officers', adminOfficersRoutes);
app.use('/api/admin/elections', adminElectionsRoutes);
app.use('/api/admin/events', adminEventsRoutes);
app.use('/api/admin/announcements', adminAnnouncementsRoutes);
app.use('/api/admin/suggestions', adminSuggestionsRoutes);
app.use('/api/admin/badges', adminBadgesRoutes);
app.use('/api/admin/ranks', adminRanksRoutes);
app.use('/api/admin/points', adminPointsRoutes);
app.use('/api/admin/skills', adminSkillsRoutes);
app.use('/api/admin/subgroups', adminSubgroupsRoutes);
app.use('/api/admin/fees', adminFeesRoutes);
app.use('/api/admin/surveys', adminSurveysRoutes);
app.use('/api/admin/evaluations', adminEvaluationsRoutes);
app.use('/api/admin/profile-options', adminProfileOptionsRoutes);
app.use('/api/admin/settings', adminSettingsRoutes);
app.use('/api/admin/launch', adminLaunchRoutes);
app.use('/api/admin/audit-logs', adminAuditLogsRoutes);
app.use('/api/admin/membership', adminMembershipRoutes);

app.use('/api/officer/treasury', officerTreasuryRoutes);
app.use('/api/officer/minutes', officerMinutesRoutes);
app.use('/api/officer/registration-fees', officerRegistrationFeesRoutes);
app.use('/api/officer/directory', officerDirectoryRoutes);

// Serve the built client when it is shipped next to the server (Embarko deploy).
const staticRoot = [path.resolve(process.cwd(), 'public'), path.resolve(process.cwd(), 'server', 'public'), path.resolve(process.cwd(), '..', 'public')].find((p) => fs.existsSync(p));
if (staticRoot && fs.existsSync(staticRoot)) {
  app.use(express.static(staticRoot));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    const indexFile = path.join(staticRoot, 'index.html');
    if (fs.existsSync(indexFile)) return res.sendFile(indexFile);
    next();
  });
}

// 404
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (err && err.name === 'MulterError') {
    return res.status(400).json({ error: err.message });
  }
  const status = err.status && Number.isInteger(err.status) ? err.status : 500;
  res.status(status).json({ error: status < 500 ? err.message : 'Something went wrong. Please try again.' });
});

export default app;
