
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const menuItems = [
  { label: "Overview", icon: "◫", path: "/dashboard" },
  { label: "User Management", icon: "♙", path: "/dashboard/users" },
  { label: "Role Management", icon: "♜", path: "/dashboard/roles" },
  { label: "Permissions", icon: "◈", path: "/dashboard/permissions" },
  { label: "Permission Groups", icon: "▦", path: "/dashboard/groups" },
  { label: "Sessions", icon: "◷", path: "/dashboard/sessions" },
  { label: "Security Settings", icon: "⚙", path: "/dashboard/security" },
  { label: "Audit Logs", icon: "▤", path: "/dashboard/audit-logs" },
];

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok || !data.authenticated) {
          router.replace("/");
          return;
        }

        setUser(data.user);
      } catch {
        router.replace("/");
      } finally {
        setLoading(false);
      }
    }

    loadUser();
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
    });

    router.replace("/");
  }

  if (loading) {
    return <main className="dashboard-loading">Loading MEGAMAX...</main>;
  }

  if (!user) return null;

  return (
    <main className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <div className="dashboard-brand">
          <div className="brand-symbol">M</div>
          <div>
            <h2>MEGAMAX</h2>
            <span>MANAGEMENT SYSTEM</span>
          </div>
        </div>

        <div className="sidebar-section-label">MAIN MENU</div>

        <nav className="dashboard-navigation">
          {menuItems.map((item) => (
            <button
              key={item.path}
              className={
                item.path === "/dashboard"
                  ? "dashboard-nav-item active"
                  : "dashboard-nav-item"
              }
              onClick={() => router.push(item.path)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="user-avatar">
              {(user.fullName || "M").charAt(0).toUpperCase()}
            </div>
            <div className="sidebar-user-info">
              <strong>{user.fullName}</strong>
              <span>{user.roleName || user.roleCode}</span>
            </div>
          </div>

          <button className="logout-button" onClick={handleLogout}>
            ↪ Sign out
          </button>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <span className="header-eyebrow">MANAGEMENT / OVERVIEW</span>
            <h1>Dashboard</h1>
          </div>

          <div className="header-profile">
            <span className="online-indicator"></span>
            <span>{user.fullName}</span>
          </div>
        </header>

        <div className="dashboard-content">
          <div className="welcome-panel">
            <div>
              <span className="welcome-label">MEGAMAX CONTROL CENTER</span>
              <h2>Welcome back, {user.fullName}.</h2>
              <p>
                Manage your organization, users, roles and security
                from one central workspace.
              </p>
            </div>
            <div className="welcome-decoration">M</div>
          </div>

          <div className="section-heading">
            <div>
              <h2>System Overview</h2>
              <p>Your management workspace</p>
            </div>
          </div>

          <div className="dashboard-cards">
            {[
              ["01", "User Management", "Manage user accounts", "/dashboard/users"],
              ["02", "Role Management", "Manage system roles", "/dashboard/roles"],
              ["03", "Permissions", "Control access privileges", "/dashboard/permissions"],
              ["04", "Security", "Manage system protection", "/dashboard/security"],
            ].map((item) => (
              <button
                className="overview-card"
                key={item[0]}
                onClick={() => router.push(item[3])}
              >
                <span className="card-number">{item[0]}</span>
                <h3>{item[1]}</h3>
                <p>{item[2]}</p>
                <span className="card-arrow">↗</span>
              </button>
            ))}
          </div>

          <div className="dashboard-footer">
            MEGAMAX MANAGEMENT SYSTEM <span>•</span> CONTROL PANEL
          </div>
        </div>
      </section>
    </main>
  );
}
