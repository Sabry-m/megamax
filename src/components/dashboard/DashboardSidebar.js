
"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const menuItems = [
  { label: "Overview", icon: "◉", path: "/dashboard" },
  { label: "User Management", icon: "♙", path: "/dashboard/users" },
  { label: "Role Management", icon: "♜", path: "/dashboard/roles" },
  { label: "Permissions", icon: "◇", path: "/dashboard/permissions" },
  { label: "Permission Groups", icon: "▦", path: "/dashboard/groups" },
  { label: "Sessions", icon: "◷", path: "/dashboard/sessions" },
  { label: "Security Settings", icon: "⚙", path: "/dashboard/security" },
  { label: "Audit Logs", icon: "▤", path: "/dashboard/audit-logs" },
];

export default function DashboardSidebar({ user }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/");
      router.refresh();
    } catch (error) {
      console.error("Logout failed:", error);
      setLoggingOut(false);
    }
  }

  return (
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
        {menuItems.map((item) => {
          const active =
            pathname === item.path ||
            (item.path !== "/dashboard" &&
              pathname.startsWith(item.path + "/"));

          return (
            <button
              key={item.path}
              type="button"
              className={
                active
                  ? "dashboard-nav-item active"
                  : "dashboard-nav-item"
              }
              onClick={() => router.push(item.path)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-user">
          <div className="user-avatar">
            {(user?.fullName || "M").charAt(0).toUpperCase()}
          </div>

          <div className="sidebar-user-info">
            <strong>{user?.fullName || "User"}</strong>
            <span>{user?.role || user?.roleName || user?.roleCode || "Member"}</span>
          </div>
        </div>

        <button
          className="logout-button"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? "Signing out..." : "↪ Sign out"}
        </button>
      </div>
    </aside>
  );
}
