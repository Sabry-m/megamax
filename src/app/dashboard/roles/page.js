"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

const menu = [
  ["◫", "Overview", "/dashboard"],
  ["♙", "User Management", "/dashboard/users"],
  ["♜", "Role Management", "/dashboard/roles"],
  ["◈", "Permissions", "/dashboard/permissions"],
  ["▦", "Permission Groups", "/dashboard/groups"],
  ["◷", "Sessions", "/dashboard/sessions"],
  ["⚙", "Security Settings", "/dashboard/security"],
  ["▤", "Audit Logs", "/dashboard/audit-logs"],
];

export default function RolesPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");

  const selectedRole = roles.find((role) => role.id === selectedId);
  const isOwner = user?.roleCode === "OWNER";

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
        const me = await meResponse.json();
        if (!meResponse.ok || !me.authenticated) {
          router.replace("/");
          return;
        }
        if (!active) return;
        setUser(me.user);

        const response = await fetch("/api/admin/roles", { cache: "no-store" });
        const data = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !data.success) throw new Error(data.message || "Unable to load roles.");
        if (!active) return;
        setRoles(data.roles || []);
        setPermissions(data.permissions || []);
        if (data.roles?.length) {
          setSelectedId(String(data.roles[0].id));
          setSelectedPermissions(data.roles[0].permissionIds || []);
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load role management.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [router]);

  function selectRole(id) {
    setSelectedId(id);
    const role = roles.find((item) => item.id === id);
    setSelectedPermissions(role?.permissionIds || []);
    setMessage("");
    setError("");
  }

  const grouped = useMemo(() => {
    const filtered = permissions.filter((permission) => {
      const text = `${permission.page_name} ${permission.page_key} ${permission.action}`.toLowerCase();
      return text.includes(search.toLowerCase());
    });
    return filtered.reduce((groups, permission) => {
      const key = permission.page_key;
      if (!groups[key]) groups[key] = { name: permission.page_name, items: [] };
      groups[key].items.push(permission);
      return groups;
    }, {});
  }, [permissions, search]);

  function togglePermission(id) {
    setSelectedPermissions((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
    setMessage("");
  }

  function togglePage(items, checked) {
    const ids = items.map((item) => Number(item.id));
    setSelectedPermissions((current) => {
      if (checked) return [...new Set([...current, ...ids])];
      return current.filter((id) => !ids.includes(id));
    });
    setMessage("");
  }

  async function savePermissions() {
    if (!selectedRole || !isOwner || selectedRole.isOwnerRole || selectedRole.code === "OWNER") return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/roles/${selectedRole.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissionIds: selectedPermissions }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save permissions.");
      setRoles((current) => current.map((role) =>
        role.id === selectedRole.id ? { ...role, permissionIds: selectedPermissions } : role
      ));
      setMessage("Role permissions saved successfully.");
    } catch (err) {
      setError(err.message || "Unable to save permissions.");
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  if (loading) return <main className="dashboard-loading">Loading MEGAMAX...</main>;

  return (
    <main className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <div className="dashboard-brand"><div className="brand-symbol">M</div><div><h2>MEGAMAX</h2><span>MANAGEMENT SYSTEM</span></div></div>
        <div className="sidebar-section-label">MAIN MENU</div>
        <nav className="dashboard-navigation">
          {menu.map(([icon, label, path]) => <button key={path} className={`dashboard-nav-item ${path === "/dashboard/roles" ? "active" : ""}`} onClick={() => router.push(path)}><span className="nav-icon">{icon}</span>{label}</button>)}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-user"><div className="user-avatar">{(user?.fullName || "M").charAt(0).toUpperCase()}</div><div className="sidebar-user-info"><strong>{user?.fullName}</strong><span>{user?.role || user?.roleCode}</span></div></div><button className="logout-button" onClick={logout}>↪ Sign out</button></div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-header"><div><span className="header-eyebrow">MANAGEMENT / ACCESS CONTROL</span><h1>Role Management</h1></div><div className="header-profile"><span className="online-indicator" />{user?.fullName}</div></header>
        <div className="access-page">
          <div className="access-page-heading"><div><span className="users-eyebrow">SYSTEM ACCESS CONTROL</span><h2>Roles & privileges</h2><p>Configure which pages and actions each role can access.</p></div><span className="access-count">{roles.length} ROLES</span></div>
          {error && <div className="access-alert error">{error}</div>}
          {message && <div className="access-alert success">{message}</div>}
          {!isOwner && <div className="access-alert info">You can view role permissions. Only the Owner can change them.</div>}
          <div className="access-layout">
            <section className="access-panel role-list-panel">
              <div className="access-panel-title"><div><h3>System roles</h3><p>Select a role to manage its access.</p></div></div>
              <div className="role-list">
                {roles.map((role) => <button key={role.id} className={`role-list-item ${selectedId === role.id ? "selected" : ""}`} onClick={() => selectRole(role.id)}><span className="role-avatar">{role.name?.charAt(0) || "R"}</span><span className="role-list-copy"><strong>{role.name}</strong><small>{role.code}</small></span>{role.code === "OWNER" && <span className="role-lock">PROTECTED</span>}</button>)}
              </div>
            </section>

            <section className="access-panel permission-editor">
              {selectedRole ? <>
                <div className="access-panel-title role-editor-heading"><div><span className="users-eyebrow">ROLE CONFIGURATION</span><h3>{selectedRole.name}</h3><p>{selectedRole.description || `Manage ${selectedRole.name} permissions.`}</p></div><span className="permission-total">{selectedPermissions.length} / {permissions.length} GRANTED</span></div>
                <div className="permission-toolbar"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pages or actions..." /><span>{Object.keys(grouped).length} PAGE GROUPS</span></div>
                <div className="permission-groups-list">
                  {Object.entries(grouped).map(([key, group]) => {
                    const ids = group.items.map((item) => Number(item.id));
                    const allChecked = ids.length > 0 && ids.every((id) => selectedPermissions.includes(id));
                    return <div className="permission-group-card" key={key}>
                      <div className="permission-group-heading"><div><strong>{group.name}</strong><small>/{key}</small></div><label className="select-all-label"><input type="checkbox" checked={allChecked} disabled={!isOwner || selectedRole.code === "OWNER" || selectedRole.isOwnerRole} onChange={(event) => togglePage(group.items, event.target.checked)} /> Select all</label></div>
                      <div className="permission-action-grid">{group.items.map((permission) => <label className="permission-action" key={permission.id}><input type="checkbox" checked={selectedPermissions.includes(Number(permission.id))} disabled={!isOwner || selectedRole.code === "OWNER" || selectedRole.isOwnerRole} onChange={() => togglePermission(Number(permission.id))} /><span>{permission.action}</span></label>)}</div>
                    </div>;
                  })}
                  {!Object.keys(grouped).length && <div className="access-empty">No permissions match your search.</div>}
                </div>
                <div className="access-editor-footer"><span>{selectedRole.code === "OWNER" || selectedRole.isOwnerRole ? "Owner access is permanently protected." : "Changes apply to users assigned to this role."}</span><button className="access-save-button" onClick={savePermissions} disabled={!isOwner || saving || selectedRole.code === "OWNER" || selectedRole.isOwnerRole}>{saving ? "Saving..." : "Save role permissions"}</button></div>
              </> : <div className="access-empty">No roles found.</div>}
            </section>
          </div>
          <div className="dashboard-footer">MEGAMAX MANAGEMENT SYSTEM <span>•</span> ROLE MANAGEMENT</div>
        </div>
      </section>
    </main>
  );
}
