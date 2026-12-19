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

const labels = { allow: "Allow", deny: "Deny", inherit: "Inherit" };

export default function PermissionsPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [values, setValues] = useState({});
  const [savedValues, setSavedValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadingPermissions, setLoadingPermissions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const isOwner = user?.roleCode === "OWNER";
  const protectedTarget = selectedUser?.isProtected || selectedUser?.roleCode === "OWNER";
  const dirty = useMemo(() => Object.keys(values).some((id) => values[id] !== savedValues[id]), [values, savedValues]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
        const me = await meResponse.json();
        if (!meResponse.ok || !me.authenticated) { router.replace("/"); return; }
        if (!active) return;
        setUser(me.user);

        const response = await fetch("/api/admin/users?page=1&limit=100&status=all", { cache: "no-store" });
        const data = await response.json();
        if (response.status === 401) { router.replace("/"); return; }
        if (!response.ok || !data.success) throw new Error(data.message || "Unable to load users.");
        if (!active) return;
        const available = (data.users || []).filter((item) => item.roleCode !== "OWNER" && !item.isProtected);
        setUsers(available);
        if (available.length) setSelectedUserId(String(available[0].id));
      } catch (err) {
        if (active) setError(err.message || "Unable to load permissions.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!selectedUserId) {
      setSelectedUser(null); setPermissions([]); setValues({}); setSavedValues({});
      return;
    }
    let active = true;
    async function loadUserPermissions() {
      setLoadingPermissions(true); setError(""); setMessage(""); setSearch(""); setFilter("all");
      try {
        const response = await fetch(`/api/admin/permissions/users/${selectedUserId}`, { cache: "no-store" });
        const data = await response.json();
        if (response.status === 401) { router.replace("/"); return; }
        if (!response.ok || !data.success) throw new Error(data.message || "Unable to load user permissions.");
        if (!active) return;
        const next = {};
        for (const permission of data.permissions || []) next[Number(permission.permission_id)] = permission.effect || "inherit";
        setSelectedUser(data.user);
        setPermissions(data.permissions || []);
        setValues(next);
        setSavedValues(next);
      } catch (err) {
        if (active) setError(err.message || "Unable to load user permissions.");
      } finally {
        if (active) setLoadingPermissions(false);
      }
    }
    loadUserPermissions();
    return () => { active = false; };
  }, [selectedUserId, router]);

  const filteredUsers = useMemo(() => users.filter((item) =>
    `${item.fullName || ""} ${item.email || ""} ${item.roleName || ""}`.toLowerCase().includes(userSearch.toLowerCase())
  ), [users, userSearch]);

  const counts = useMemo(() => {
    const result = { allow: 0, deny: 0, inherit: 0 };
    permissions.forEach((permission) => { result[values[Number(permission.permission_id)] || "inherit"] += 1; });
    return result;
  }, [permissions, values]);

  const groups = useMemo(() => {
    const filtered = permissions.filter((permission) => {
      const id = Number(permission.permission_id);
      const value = values[id] || "inherit";
      const matchesSearch = `${permission.page_name} ${permission.page_key} ${permission.action}`.toLowerCase().includes(search.toLowerCase());
      const matchesFilter = filter === "all" || (filter === "overrides" ? value !== "inherit" : value === "inherit");
      return matchesSearch && matchesFilter;
    });
    return filtered.reduce((result, permission) => {
      const key = permission.page_key;
      if (!result[key]) result[key] = { name: permission.page_name, items: [] };
      result[key].items.push(permission);
      return result;
    }, {});
  }, [permissions, values, search, filter]);

  function changePermission(id, effect) {
    setValues((current) => ({ ...current, [id]: effect }));
    setMessage("");
  }

  async function savePermissions() {
    if (!isOwner || !selectedUser || protectedTarget || !dirty) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/permissions/users/${selectedUserId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: permissions.map((permission) => ({
          permissionId: Number(permission.permission_id),
          effect: values[Number(permission.permission_id)] || "inherit",
        })) }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save user permissions.");
      setSavedValues({ ...values });
      setMessage("Access settings saved successfully.");
    } catch (err) {
      setError(err.message || "Unable to save user permissions.");
    } finally { setSaving(false); }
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
        <nav className="dashboard-navigation">{menu.map(([icon, label, path]) => <button key={path} className={`dashboard-nav-item ${path === "/dashboard/permissions" ? "active" : ""}`} onClick={() => router.push(path)}><span className="nav-icon">{icon}</span>{label}</button>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-user"><div className="user-avatar">{(user?.fullName || "M").charAt(0).toUpperCase()}</div><div className="sidebar-user-info"><strong>{user?.fullName}</strong><span>{user?.role || user?.roleCode}</span></div></div><button className="logout-button" onClick={logout}>↪ Sign out</button></div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-header"><div><span className="header-eyebrow">MANAGEMENT / ACCESS CONTROL</span><h1>Permissions Management</h1></div><div className="header-profile"><span className="online-indicator" />{user?.fullName}</div></header>
        <div className="acx-page">
          <div className="acx-heading"><div><span className="users-eyebrow">ACCESS CONTROL CENTRE</span><h2>Manage user access</h2><p>Choose what each user can view, create, edit or delete. Individual settings override their role and groups.</p></div><span className="acx-user-total">{users.length} USERS</span></div>
          {error && <div className="access-alert error">{error}</div>}
          {message && <div className="access-alert success">{message}</div>}
          {!isOwner && <div className="access-alert info">You can view access settings. Only the Owner can change individual permissions.</div>}

          <section className="acx-user-panel">
            <div className="acx-section-heading"><div><span className="acx-step">STEP 1</span><h3>Select an account</h3><p>Search for the person whose access you want to review.</p></div></div>
            <div className="acx-user-select-row">
              <input className="acx-search" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Search by name, email or role..." />
              <select className="acx-user-select" value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)}>
                {filteredUsers.map((item) => <option key={item.id} value={String(item.id)}>{item.fullName} — {item.roleName}</option>)}
              </select>
            </div>
            {selectedUser && <div className="acx-selected-user"><div className="acx-avatar">{selectedUser.fullName?.charAt(0)?.toUpperCase() || "U"}</div><div className="acx-selected-copy"><strong>{selectedUser.fullName}</strong><span>{selectedUser.email}</span></div><span className="acx-role-pill">{selectedUser.roleCode}</span>{protectedTarget && <span className="acx-protected-pill">Protected account</span>}</div>}
            {!filteredUsers.length && <div className="access-empty">No matching users found.</div>}
          </section>

          {selectedUser && <>
            <div className="acx-step-title"><div><span className="acx-step">STEP 2</span><h3>Review and configure permissions</h3><p>Each permission controls one action on one part of MEGAMAX.</p></div>{dirty && <span className="acx-unsaved">● Unsaved changes</span>}</div>
            <div className="acx-stats">
              <div className="acx-stat"><span className="acx-stat-icon acx-green">✓</span><div><strong>{counts.allow}</strong><span>Explicitly allowed</span></div></div>
              <div className="acx-stat"><span className="acx-stat-icon acx-red">×</span><div><strong>{counts.deny}</strong><span>Explicitly denied</span></div></div>
              <div className="acx-stat"><span className="acx-stat-icon acx-grey">↳</span><div><strong>{counts.inherit}</strong><span>Inherited from role/group</span></div></div>
            </div>

            <div className="acx-explainer"><strong>Understand the access options</strong><div><span><b className="acx-dot acx-dot-allow" /> <b>Allow</b> — grant this action to the user.</span><span><b className="acx-dot acx-dot-deny" /> <b>Deny</b> — block this action, even if their role or group grants it.</span><span><b className="acx-dot acx-dot-inherit" /> <b>Inherit</b> — use access from their role or permission groups.</span></div></div>

            <div className="acx-permission-toolbar"><div><span className="acx-step">PERMISSION LIST</span><h3>Page access</h3></div><input className="acx-search acx-permission-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pages or actions..." /></div>
            <div className="acx-filter-tabs" role="group" aria-label="Filter permissions">
              <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All permissions <span>{permissions.length}</span></button>
              <button className={filter === "overrides" ? "active" : ""} onClick={() => setFilter("overrides")}>Custom overrides <span>{counts.allow + counts.deny}</span></button>
              <button className={filter === "inherit" ? "active" : ""} onClick={() => setFilter("inherit")}>Inherited <span>{counts.inherit}</span></button>
            </div>

            {loadingPermissions ? <div className="acx-loading">Loading this user's permissions...</div> : <div className="acx-groups">
              {Object.entries(groups).map(([key, group]) => <details className="acx-group" key={key} open>
                <summary><span className="acx-group-name"><strong>{group.name}</strong><small>/{key}</small></span><span className="acx-group-meta">{group.items.length} {group.items.length === 1 ? "permission" : "permissions"}</span><span className="acx-chevron">⌄</span></summary>
                <div className="acx-group-body">{group.items.map((permission) => {
                  const id = Number(permission.permission_id);
                  const value = values[id] || "inherit";
                  return <div className="acx-permission-row" key={id}>
                    <div className="acx-action-copy"><strong>{permission.action.charAt(0).toUpperCase() + permission.action.slice(1)}</strong><span>{group.name} · {permission.action} access</span></div>
                    <div className="acx-choice" role="group" aria-label={`${group.name} ${permission.action} permission`}>
                      {(["allow", "deny", "inherit"]).map((option) => <button key={option} type="button" disabled={!isOwner || protectedTarget} aria-pressed={value === option} className={`${value === option ? `selected ${option}` : ""}`} onClick={() => changePermission(id, option)}>{labels[option]}</button>)}
                    </div>
                  </div>;
                })}</div>
              </details>)}
              {!Object.keys(groups).length && <div className="access-empty">No permissions match these filters.</div>}
            </div>}

            <div className="acx-savebar"><div><strong>{dirty ? "You have unsaved changes" : "All changes are saved"}</strong><span>{dirty ? "Save your changes to apply the new access settings." : "Your current individual access settings are up to date."}</span></div><button className="access-save-button" onClick={savePermissions} disabled={!isOwner || saving || !dirty || protectedTarget}>{saving ? "Saving..." : "Save changes"}</button></div>
          </>}
          <div className="dashboard-footer">MEGAMAX MANAGEMENT SYSTEM <span>•</span> PERMISSIONS MANAGEMENT</div>
        </div>
      </section>
    </main>
  );
}
