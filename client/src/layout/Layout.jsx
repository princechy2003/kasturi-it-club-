import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../api/client.js';

const OFFICER_ROLES = [
  'president',
  'vice_president',
  'secretary',
  'treasurer',
  'public_relations_head',
  'co_vice_president',
  'co_secretary',
  'co_treasurer',
  'co_public_relations_head',
];
const STAFF_ROLES = [...OFFICER_ROLES, 'admin', 'group_leader'];

export default function Layout() {
  const { member, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notif, setNotif] = useState({ unread_announcements: 0 });
  const navigate = useNavigate();
  const location = useLocation();

  // The unread badge used to poll every 20 seconds, even in a hidden tab.
  // That was the single biggest source of database work in the app: each
  // poll costs a session lookup plus a count. Now it polls once a minute,
  // skips hidden tabs entirely, and refreshes the moment the tab comes
  // back into view — so the badge is never stale when someone looks at it.
  useEffect(() => {
    if (!member) return;
    loadNotif();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadNotif();
    }, 60000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') loadNotif();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [member?.id]);

  function loadNotif() {
    api.get('/notifications/summary').then(setNotif).catch(() => {});
  }

  if (!member) return null;

  const isEvaluator = member.roles.includes('teacher') || member.roles.includes('principal');
  const isStaff = member.roles.some((r) => STAFF_ROLES.includes(r));
  const canManageLetters = member.roles.some((r) => ['secretary', 'president', 'admin'].includes(r));

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const initials = (member.full_name || '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-badge">
            <img src="/logo.png" alt="IT Core" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </span>
          IT Core
        </div>
        <button className="header-btn" onClick={() => setDrawerOpen(true)} aria-label="Menu" style={{ position: 'relative' }}>
          ☰
          {notif.unread_announcements > 0 && <span className="nav-dot" />}
        </button>
      </header>

      <main className="app-main">
        {/* Keyed by path so each page fades in on navigation. */}
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      <nav className="app-bottom-nav">
        <NavLink to="/" end className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
          <span className="nav-icon">🏠</span>Home
        </NavLink>
        <NavLink to="/events" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
          <span className="nav-icon">📅</span>Events
        </NavLink>
        <NavLink to="/rank" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
          <span className="nav-icon">🚀</span>Progress
        </NavLink>
        <NavLink to="/profile" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
          <span className="nav-icon">👤</span>Profile
        </NavLink>
      </nav>

      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <div className="drawer">
            <div className="row-between">
              <h2>Menu</h2>
              <button className="header-btn" style={{ background: '#f0f2f1', color: '#333' }} onClick={() => setDrawerOpen(false)}>
                ✕
              </button>
            </div>

            <div className="list-row" style={{ marginBottom: 6 }}>
              <div className="avatar">{member.photo_path ? <img src={`/uploads/candidates/${member.photo_path}`} alt="" /> : initials}</div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{member.full_name}</div>
                <div className="muted">{member.member_id}</div>
              </div>
            </div>

            <div className="drawer-section">Club</div>
            <DrawerLink to="/points" onClick={() => setDrawerOpen(false)} icon="⭐" label="Points" />
            <DrawerLink to="/badges" onClick={() => setDrawerOpen(false)} icon="🏅" label="Badges" />
            <DrawerLink to="/subgroup" onClick={() => setDrawerOpen(false)} icon="👥" label="My Subgroup" />
            <DrawerLink to="/skills" onClick={() => setDrawerOpen(false)} icon="🧠" label="My Skills" />
            <DrawerLink
              to="/announcements"
              onClick={() => setDrawerOpen(false)}
              icon="📢"
              label="Announcements"
              badge={notif.unread_announcements > 0}
            />
            <DrawerLink to="/polls" onClick={() => setDrawerOpen(false)} icon="📊" label="Polls" />
            <DrawerLink to="/elections" onClick={() => setDrawerOpen(false)} icon="🗳️" label="Elections" />
            <DrawerLink to="/surveys" onClick={() => setDrawerOpen(false)} icon="📝" label="Surveys" />
            <DrawerLink to="/suggestions" onClick={() => setDrawerOpen(false)} icon="💬" label="Suggestions" />
            <DrawerLink to="/candidacy" onClick={() => setDrawerOpen(false)} icon="🙋" label="Run for a Position" />
            <DrawerLink to="/fees" onClick={() => setDrawerOpen(false)} icon="💳" label="My Fees" />
            <DrawerLink to="/membership" onClick={() => setDrawerOpen(false)} icon="🪪" label="My Membership" />
            <DrawerLink to="/teams" onClick={() => setDrawerOpen(false)} icon="🧩" label="Teams" />
            <DrawerLink to="/tasks" onClick={() => setDrawerOpen(false)} icon="✅" label="Tasks" />

            {isEvaluator && (
              <>
                <div className="drawer-section">Evaluator</div>
                <DrawerLink to="/evaluate" onClick={() => setDrawerOpen(false)} icon="📋" label="My Evaluations" />
              </>
            )}

            {canManageLetters && (
              <>
                <div className="drawer-section">Officer</div>
                <DrawerLink to="/letters" onClick={() => setDrawerOpen(false)} icon="✉️" label="Letters" />
                {(member.roles.includes('president') || member.roles.includes('secretary') || member.roles.includes('admin')) && (
                  <DrawerLink to="/signatures" onClick={() => setDrawerOpen(false)} icon="✍️" label="My Signature" />
                )}
              </>
            )}

            <div className="drawer-section">Account</div>
            <DrawerLink to="/profile/password" onClick={() => setDrawerOpen(false)} icon="🔒" label="Change Password" />
            {isStaff && (
              <NavLink to="/admin" className="drawer-link" style={{ color: 'var(--teal-700)', fontWeight: 700 }}>
                🛠️ Officer / Admin Panel
              </NavLink>
            )}
            <button
              onClick={handleLogout}
              className="drawer-link"
              style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
            >
              🚪 Log Out
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DrawerLink({ to, icon, label, onClick, badge }) {
  return (
    <NavLink to={to} className="drawer-link" onClick={onClick} style={{ position: 'relative' }}>
      <span>{icon}</span> {label}
      {badge && <span className="nav-dot" style={{ position: 'static', marginLeft: 6 }} />}
    </NavLink>
  );
}
