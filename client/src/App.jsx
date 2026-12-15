import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { applyBrandColor } from './utils/theme.js';
import api from './api/client.js';
import RequireAuth from './components/RequireAuth.jsx';
import Layout from './layout/Layout.jsx';
import Loading from './components/Loading.jsx';
import Maintenance from './pages/Maintenance.jsx';

import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Elections from './pages/Elections.jsx';
import Vote from './pages/Vote.jsx';
import Events from './pages/Events.jsx';
import Points from './pages/Points.jsx';
import Rank from './pages/Rank.jsx';
import Membership from './pages/Membership.jsx';
import Teams from './pages/Teams.jsx';
import TeamDetail from './pages/TeamDetail.jsx';
import Badges from './pages/Badges.jsx';
import Subgroup from './pages/Subgroup.jsx';
import Skills from './pages/Skills.jsx';
import Tasks from './pages/Tasks.jsx';
import Fees from './pages/Fees.jsx';
import Announcements from './pages/Announcements.jsx';
import Suggestions from './pages/Suggestions.jsx';
import Surveys from './pages/Surveys.jsx';
import SurveyFill from './pages/SurveyFill.jsx';
import Candidacy from './pages/Candidacy.jsx';
import Evaluate from './pages/Evaluate.jsx';
import EvaluateCandidate from './pages/EvaluateCandidate.jsx';
import Letters from './pages/Letters.jsx';
import Signatures from './pages/Signatures.jsx';
import Profile from './pages/Profile.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Polls from './pages/Polls.jsx';

import RequireStaff from './components/RequireStaff.jsx';
import AdminLayout from './layout/AdminLayout.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AdminOfficers from './pages/admin/AdminOfficers.jsx';
import AdminRegistrationFees from './pages/admin/AdminRegistrationFees.jsx';
import AdminTreasury from './pages/admin/AdminTreasury.jsx';
import AdminMinutes from './pages/admin/AdminMinutes.jsx';
import AdminMembers from './pages/admin/AdminMembers.jsx';
import AdminSubgroups from './pages/admin/AdminSubgroups.jsx';
import AdminElections from './pages/admin/AdminElections.jsx';
import AdminElectionDetail from './pages/admin/AdminElectionDetail.jsx';
import AdminEvents from './pages/admin/AdminEvents.jsx';
import AdminAnnouncements from './pages/admin/AdminAnnouncements.jsx';
import AdminSuggestions from './pages/admin/AdminSuggestions.jsx';
import AdminPoints from './pages/admin/AdminPoints.jsx';
import AdminRanks from './pages/admin/AdminRanks.jsx';
import AdminBadges from './pages/admin/AdminBadges.jsx';
import AdminSkills from './pages/admin/AdminSkills.jsx';
import AdminFees from './pages/admin/AdminFees.jsx';
import AdminSurveys from './pages/admin/AdminSurveys.jsx';
import AdminEvaluations from './pages/admin/AdminEvaluations.jsx';
import AdminProfileOptions from './pages/admin/AdminProfileOptions.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import AdminLaunch from './pages/admin/AdminLaunch.jsx';
import AdminAuditLogs from './pages/admin/AdminAuditLogs.jsx';
import AdminMembership from './pages/admin/AdminMembership.jsx';

export default function App() {
  const { loading, member } = useAuth();
  const [site, setSite] = useState(null);
  const [siteLoaded, setSiteLoaded] = useState(false);

  const loadSite = useCallback(async () => {
    try {
      const s = await api.get('/settings/public');
      setSite(s);
      if (s.primary_color) applyBrandColor(s.primary_color);
    } catch {
      // branding is cosmetic — never block the app on this
    } finally {
      setSiteLoaded(true);
    }
  }, []);

  // Runs once, regardless of login state, so the brand color is applied
  // on the public login screen too — not just after signing in.
  useEffect(() => {
    loadSite();
  }, [loadSite]);

  if (!siteLoaded || loading) return <Loading label="Loading…" />;

  // While maintenance mode is on, everyone sees the launch page unless they
  // unlocked preview mode or signed in as staff who can switch it back off.
  const staffBypass = !!member && member.roles.some((r) => r === 'admin' || r === 'president');
  if (site?.maintenance?.mode && !site.maintenance.preview_active && !staffBypass) {
    return <Maintenance site={site} onUnlocked={loadSite} />;
  }

  return (
    <Routes>
      <Route path="/login" element={member ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/forgot-password" element={member ? <Navigate to="/" replace /> : <ForgotPassword />} />
      <Route path="/reset-password" element={member ? <Navigate to="/" replace /> : <ResetPassword />} />
      <Route path="/register" element={member ? <Navigate to="/" replace /> : <Register />} />

      <Route
        path="/"
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="elections" element={<Elections />} />
        <Route path="elections/:id/vote" element={<Vote />} />
        <Route path="events" element={<Events />} />
        <Route path="points" element={<Points />} />
        <Route path="rank" element={<Rank />} />
        <Route path="membership" element={<Membership />} />
        <Route path="teams" element={<Teams />} />
        <Route path="teams/:id" element={<TeamDetail />} />
        <Route path="badges" element={<Badges />} />
        <Route path="subgroup" element={<Subgroup />} />
        <Route path="skills" element={<Skills />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="fees" element={<Fees />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="suggestions" element={<Suggestions />} />
        <Route path="surveys" element={<Surveys />} />
        <Route path="surveys/:id" element={<SurveyFill />} />
        <Route path="candidacy" element={<Candidacy />} />
        <Route path="evaluate" element={<Evaluate />} />
        <Route path="evaluate/:assignmentId" element={<EvaluateCandidate />} />
        <Route path="letters" element={<Letters />} />
        <Route path="signatures" element={<Signatures />} />
        <Route path="profile" element={<Profile />} />
        <Route path="profile/password" element={<ChangePassword />} />
        <Route path="polls" element={<Polls />} />
      </Route>

      <Route
        path="/admin"
        element={
          <RequireStaff>
            <AdminLayout />
          </RequireStaff>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="officers" element={<AdminOfficers />} />
        <Route path="registration-fees" element={<AdminRegistrationFees />} />
        <Route path="treasury" element={<AdminTreasury />} />
        <Route path="minutes" element={<AdminMinutes />} />
        <Route path="members" element={<AdminMembers />} />
        <Route path="membership" element={<AdminMembership />} />
        <Route path="subgroups" element={<AdminSubgroups />} />
        <Route path="elections" element={<AdminElections />} />
        <Route path="elections/:id" element={<AdminElectionDetail />} />
        <Route path="events" element={<AdminEvents />} />
        <Route path="announcements" element={<AdminAnnouncements />} />
        <Route path="suggestions" element={<AdminSuggestions />} />
        <Route path="points" element={<AdminPoints />} />
        <Route path="ranks" element={<AdminRanks />} />
        <Route path="badges" element={<AdminBadges />} />
        <Route path="skills" element={<AdminSkills />} />
        <Route path="fees" element={<AdminFees />} />
        <Route path="surveys" element={<AdminSurveys />} />
        <Route path="evaluations" element={<AdminEvaluations />} />
        <Route path="profile-options" element={<AdminProfileOptions />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="launch" element={<AdminLaunch />} />
        <Route path="audit-logs" element={<AdminAuditLogs />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
