import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Boxes,
  Vote,
  ClipboardList,
  CalendarDays,
  Megaphone,
  MessageSquareText,
  FileText,
  Star,
  Rocket,
  Award,
  Brain,
  Wallet,
  Landmark,
  NotebookPen,
  ListChecks,
  Settings,
  ScrollText,
  IdCard,
  LogOut,
  UserCircle,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      {
        to: '/admin',
        label: 'Dashboard',
        icon: LayoutDashboard,
        end: true,
        roles: ['admin', 'president', 'vice_president', 'co_vice_president'],
      },
    ],
  },
  {
    label: 'People',
    items: [
      { to: '/admin/members', label: 'Members', icon: Users, roles: ['admin', 'co_secretary'] },
      {
        to: '/admin/membership',
        label: 'Membership',
        icon: IdCard,
        roles: ['admin', 'treasurer', 'secretary', 'co_treasurer', 'co_secretary'],
      },
      { to: '/admin/subgroups', label: 'Subgroups', icon: Boxes, roles: ['admin', 'vice_president', 'co_vice_president'] },
    ],
  },
  {
    label: 'Elections',
    items: [
      { to: '/admin/elections', label: 'Elections', icon: Vote, roles: ['admin'] },
      { to: '/admin/evaluations', label: 'Evaluations', icon: ClipboardList, roles: ['admin'] },
    ],
  },
  {
    label: 'Engagement',
    items: [
      {
        to: '/admin/events',
        label: 'Events',
        icon: CalendarDays,
        roles: ['admin', 'president', 'vice_president', 'public_relations_head', 'co_vice_president', 'co_public_relations_head'],
      },
      {
        to: '/admin/announcements',
        label: 'Announcements',
        icon: Megaphone,
        roles: ['admin', 'president', 'public_relations_head', 'co_public_relations_head'],
      },
      {
        to: '/admin/suggestions',
        label: 'Suggestions',
        icon: MessageSquareText,
        roles: ['admin', 'secretary', 'co_secretary', 'president'],
      },
      { to: '/admin/surveys', label: 'Surveys', icon: FileText, roles: ['admin'] },
    ],
  },
  {
    label: 'Officer Hub',
    items: [
      { to: '/admin/officers', label: 'Officers', icon: Landmark, roles: ['admin', 'president'] },
      {
        to: '/admin/registration-fees',
        label: 'Registration Fees',
        icon: Wallet,
        roles: [
          'admin',
          'president',
          'vice_president',
          'treasurer',
          'secretary',
          'public_relations_head',
          'co_vice_president',
          'co_treasurer',
          'co_secretary',
          'co_public_relations_head',
        ],
      },
      {
        to: '/admin/treasury',
        label: 'Treasury',
        icon: Landmark,
        roles: ['admin', 'treasurer', 'president', 'vice_president', 'co_treasurer', 'co_vice_president'],
      },
      {
        to: '/admin/minutes',
        label: 'Meeting Minutes',
        icon: NotebookPen,
        roles: ['admin', 'secretary', 'president', 'vice_president', 'co_secretary', 'co_vice_president'],
      },
      { to: '/letters', label: 'Letters', icon: FileText, roles: ['admin', 'secretary', 'co_secretary', 'president'], external: true },
    ],
  },
  {
    label: 'Recognition',
    items: [
      { to: '/admin/points', label: 'Points', icon: Star, roles: ['admin'] },
      { to: '/admin/ranks', label: 'Ranks', icon: Rocket, roles: ['admin'] },
      { to: '/admin/badges', label: 'Badges', icon: Award, roles: ['admin'] },
      { to: '/admin/skills', label: 'Skills', icon: Brain, roles: ['admin'] },
    ],
  },
  {
    label: 'Finance',
    items: [{ to: '/admin/fees', label: 'Fees', icon: Wallet, roles: ['admin', 'treasurer', 'co_treasurer', 'president'] }],
  },
  {
    label: 'Configuration',
    items: [
      { to: '/admin/profile-options', label: 'Profile Lists', icon: ListChecks, roles: ['admin'] },
      { to: '/admin/settings', label: 'Club Settings', icon: Settings, roles: ['admin'] },
      { to: '/admin/launch', label: 'Launch Page', icon: Rocket, roles: ['admin', 'president'] },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: ['admin'] },
    ],
  },
];

export default function AdminLayout() {
  const { member, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.some((r) => member.roles.includes(r))),
  })).filter((group) => group.items.length > 0);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  function NavItem({ item, onClick }) {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onClick}
        className={({ isActive }) => 'admin-nav-link' + (isActive && !item.external ? ' active' : '')}
      >
        <Icon size={16} strokeWidth={2} /> {item.label}
      </NavLink>
    );
  }

  return (
    <div className="app-shell" style={{ maxWidth: 1080 }}>
      <header className="app-header">
        <div className="brand">
          <span className="brand-badge">
            <img src="/logo.png" alt="IT Core" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </span>
          IT Core <span className="admin-badge-tag">Staff</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="header-btn" onClick={() => navigate('/')} title="Member view">
            <UserCircle size={18} />
          </button>
          <button className="header-btn" onClick={() => setDrawerOpen(true)} aria-label="Menu">
            <Menu size={18} />
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', flex: 1 }}>
        <nav className="admin-sidebar">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <div className="drawer-section" style={{ marginLeft: 0 }}>
                {group.label}
              </div>
              {group.items.map((item) => (
                <NavItem key={item.to} item={item} />
              ))}
            </div>
          ))}
          <button
            onClick={handleLogout}
            className="admin-nav-link"
            style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', marginTop: 12 }}
          >
            <LogOut size={16} /> Log Out
          </button>
        </nav>

        <main className="app-main" style={{ flex: 1 }}>
          {/* Keyed by path so each page fades in on navigation. */}
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>

      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <div className="drawer">
            <div className="row-between">
              <h2>Menu</h2>
              <button className="header-btn" style={{ background: '#f0f2f1', color: '#333' }} onClick={() => setDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>
            {visibleGroups.map((group) => (
              <div key={group.label}>
                <div className="drawer-section">{group.label}</div>
                {group.items.map((item) => (
                  <NavItem key={item.to} item={item} onClick={() => setDrawerOpen(false)} />
                ))}
              </div>
            ))}
            <div className="drawer-section">Account</div>
            <button
              onClick={handleLogout}
              className="drawer-link"
              style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
            >
              <LogOut size={16} /> Log Out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
