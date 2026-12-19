"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";
const styles = {
  page: { padding: "32px", maxWidth: "1450px", margin: "0 auto", color: "#18221b" },
  muted: { color: "#788179", fontSize: "13px" },
  panel: { background: "#fff", border: "1px solid #e5e9e4", borderRadius: "14px", padding: "22px" },
  button: { border: 0, borderRadius: "8px", padding: "10px 16px", cursor: "pointer", fontWeight: 600 },
  input: { width: "100%", padding: "11px 12px", border: "1px solid #dfe5dd", borderRadius: "8px", outline: "none", background: "#fff", color: "#18221b" },
  label: { display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "7px", color: "#657067" },
};

export default function GroupsPage() {
    const [user, setUser] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function loadCurrentUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok || !data.authenticated) {
          window.location.replace("/");
          return;
        }

        if (mounted) {
          setUser(data.user);
        }
      } catch (error) {
        console.error("Unable to load current user:", error);
        window.location.replace("/");
      }
    }

    loadCurrentUser();

    return () => {
      mounted = false;
    };
  }, []);
  const [groups, setGroups] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [permissionIds, setPermissionIds] = useState([]);
  const [userIds, setUserIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [permissionSearch, setPermissionSearch] = useState("");
  const [groupSearch, setGroupSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const request = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
      cache: "no-store",
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Request failed.");
    }

    return data;
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [groupData, permissionData, userData] = await Promise.all([
        request("/api/admin/groups"),
        request("/api/admin/permissions"),
        request("/api/admin/users?status=active&limit=100&page=1"),
      ]);

      setGroups(groupData.groups || []);
      setPermissions(permissionData.permissions || []);
      setUsers(userData.users || []);

      if (selectedId) {
        const stillExists = (groupData.groups || []).some(
          group => String(group.id) === String(selectedId)
        );

        if (!stillExists) {
          setSelectedId("");
          setSelectedGroup(null);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectGroup = async (id) => {
    setSelectedId(String(id));
    setSelectedGroup(null);
    setError("");
    setMessage("");

    try {
      const data = await request(`/api/admin/groups/${id}`);

      setSelectedGroup(data.group);
      setGroupName(data.group.name || "");
      setDescription(data.group.description || "");
      setPermissionIds((data.permissionIds || []).map(Number));
      setUserIds((data.userIds || []).map(String));
    } catch (err) {
      setError(err.message);
    }
  };

  const createGroup = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await request("/api/admin/groups", {
        method: "POST",
        body: JSON.stringify({ name: groupName, description }),
      });

      setShowCreate(false);
      setMessage(data.message || "Group created.");
      setGroupName("");
      setDescription("");

      await loadData();

      if (data.groupId) {
        await selectGroup(data.groupId);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveGroupDetails = async () => {
    if (!selectedId) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await request(`/api/admin/groups/${selectedId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: groupName,
          description,
          isActive: Boolean(selectedGroup?.is_active),
        }),
      });

      setMessage(data.message || "Group details saved.");
      await loadData();
      await selectGroup(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const savePermissions = async () => {
    if (!selectedId) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await request(
        `/api/admin/groups/${selectedId}/permissions`,
        {
          method: "PUT",
          body: JSON.stringify({ permissionIds }),
        }
      );

      setMessage(data.message || "Permissions saved.");
      await loadData();
      await selectGroup(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveMembers = async () => {
    if (!selectedId) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await request(
        `/api/admin/groups/${selectedId}/members`,
        {
          method: "PUT",
          body: JSON.stringify({ userIds }),
        }
      );

      setMessage(data.message || "Members saved.");
      await loadData();
      await selectGroup(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    if (!selectedId || !selectedGroup) return;

    const nextActive = !Boolean(selectedGroup.is_active);

    if (!nextActive && !window.confirm(
      "Deactivate this group? Members will no longer receive its permissions."
    )) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const data = await request(`/api/admin/groups/${selectedId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: groupName,
          description,
          isActive: nextActive,
        }),
      });

      setMessage(data.message || "Group status updated.");
      await loadData();
      await selectGroup(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredGroups = useMemo(() => {
    const term = groupSearch.toLowerCase();

    return groups.filter(group =>
      `${group.name} ${group.description || ""}`.toLowerCase().includes(term)
    );
  }, [groups, groupSearch]);

  const groupedPermissions = useMemo(() => {
    const term = permissionSearch.toLowerCase();
    const result = {};

    for (const permission of permissions) {
      const key = permission.page_key;

      const searchable =
        `${permission.page_name} ${permission.page_key} ${permission.action}`.toLowerCase();

      if (term && !searchable.includes(term)) continue;

      if (!result[key]) {
        result[key] = {
          key,
          name: permission.page_name,
          items: [],
        };
      }

      result[key].items.push(permission);
    }

    return Object.values(result);
  }, [permissions, permissionSearch]);

  const togglePermission = (id) => {
    const numericId = Number(id);

    setPermissionIds(current =>
      current.includes(numericId)
        ? current.filter(value => value !== numericId)
        : [...current, numericId]
    );
  };

  const togglePage = (items) => {
    const ids = items.map(item => Number(item.id));
    const allSelected = ids.every(id => permissionIds.includes(id));

    setPermissionIds(current =>
      allSelected
        ? current.filter(id => !ids.includes(id))
        : [...new Set([...current, ...ids])]
    );
  };

  const filteredUsers = useMemo(() => {
    const term = userSearch.toLowerCase();

    return users.filter(user =>
      `${user.fullName} ${user.email} ${user.roleName}`.toLowerCase().includes(term)
    );
  }, [users, userSearch]);

  const toggleUser = (id) => {
    const value = String(id);

    setUserIds(current =>
      current.includes(value)
        ? current.filter(item => item !== value)
        : [...current, value]
    );
  };

  const allVisibleUsersSelected =
    filteredUsers.length > 0 &&
    filteredUsers.every(user => userIds.includes(String(user.id)));

  const toggleVisibleUsers = () => {
    const visibleIds = filteredUsers.map(user => String(user.id));

    setUserIds(current =>
      allVisibleUsersSelected
        ? current.filter(id => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])]
    );
  };

  const activeGroups = groups.filter(group => Boolean(group.is_active)).length;
  const totalMembers = groups.reduce(
    (sum, group) => sum + Number(group.member_count || 0), 0
  );

  return (
    <main className="dashboard-shell">
      <DashboardSidebar user={user} />

      <section className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <span className="header-eyebrow">
              MEGAMAX MANAGEMENT SYSTEM
            </span>
            <h1>Permission Groups</h1>
          </div>

          <div className="header-profile">
            <span className="online-indicator"></span>
            <span>{user?.fullName || "Loading user..."}</span>
          </div>
        </header>

        <div className="dashboard-content">
          <div style={styles.page}>
      <style jsx>{`
        .groups-grid {
          display: grid;
          grid-template-columns: 320px minmax(0, 1fr);
          gap: 22px;
          align-items: start;
        }
        .group-item {
          width: 100%;
          text-align: left;
          padding: 14px;
          border: 1px solid #e7ebe5;
          background: #fff;
          border-radius: 10px;
          cursor: pointer;
          margin-top: 9px;
          color: #18221b;
        }
        .group-item.selected {
          border-color: #a4c639;
          background: #f5f8ed;
        }
        .permission-card {
          border: 1px solid #e6eae5;
          border-radius: 10px;
          padding: 15px;
          margin-top: 12px;
          background: #fff;
        }
        .permission-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 10px 0;
          border-top: 1px solid #eef0ec;
          font-size: 13px;
        }
        .primary {
          background: #173b29;
          color: white;
        }
        .secondary {
          background: #edf2e6;
          color: #28442b;
        }
        .danger {
          background: #fff0ed;
          color: #a33a2e;
        }
        .user-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 11px 4px;
          border-bottom: 1px solid #eef0ec;
        }
        .user-row input, .permission-row input {
          accent-color: #729b2c;
          width: 16px;
          height: 16px;
        }
        @media(max-width: 900px) {
          .groups-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <div style={{ marginBottom: 26 }}>
        <div style={{ fontSize: 10, letterSpacing: 3, color: "#8a948a", marginBottom: 10 }}>
          MANAGEMENT / ACCESS CONTROL
        </div>
        <h1 style={{ fontSize: 30, fontWeight: 500, margin: 0 }}>
          Permission Groups
        </h1>
        <p style={styles.muted}>
          Organise users into groups and grant shared access to MEGAMAX modules.
        </p>
      </div>

      {error && (
        <div style={{ background: "#fff0ed", color: "#a33a2e", padding: 13, borderRadius: 9, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {message && (
        <div style={{ background: "#eef6e7", color: "#315c28", padding: 13, borderRadius: 9, marginBottom: 16 }}>
          {message}
        </div>
      )}

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(3,minmax(0,1fr))",
        gap: 14,
        marginBottom: 22
      }}>
        {[
          ["TOTAL GROUPS", groups.length],
          ["ACTIVE GROUPS", activeGroups],
          ["GROUP MEMBERSHIPS", totalMembers],
        ].map(([label, value]) => (
          <div key={label} style={styles.panel}>
            <div style={{ ...styles.muted, letterSpacing: 1 }}>{label}</div>
            <div style={{ fontSize: 27, fontWeight: 600, marginTop: 8 }}>{value}</div>
          </div>
        ))}
      </div>

      <div className="groups-grid">
        <section style={styles.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 style={{ fontSize: 18, margin: 0 }}>Groups</h2>
            <button
              className="primary"
              style={styles.button}
              onClick={() => {
                setGroupName("");
                setDescription("");
                setShowCreate(true);
                setError("");
              }}
            >
              + Create
            </button>
          </div>

          <input
            style={{ ...styles.input, marginTop: 18 }}
            placeholder="Search groups..."
            value={groupSearch}
            onChange={event => setGroupSearch(event.target.value)}
          />

          {loading ? (
            <p style={styles.muted}>Loading groups...</p>
          ) : filteredGroups.length === 0 ? (
            <p style={styles.muted}>No groups found. Create your first group.</p>
          ) : filteredGroups.map(group => (
            <button
              key={group.id}
              className={`group-item ${String(group.id) === selectedId ? "selected" : ""}`}
              onClick={() => selectGroup(group.id)}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{group.name}</strong>
                <span style={{
                  fontSize: 10,
                  color: group.is_active ? "#397c42" : "#a33a2e",
                  fontWeight: 700
                }}>
                  {group.is_active ? "ACTIVE" : "INACTIVE"}
                </span>
              </div>
              <div style={{ ...styles.muted, marginTop: 7 }}>
                {Number(group.permission_count || 0)} permissions · {Number(group.member_count || 0)} members
              </div>
            </button>
          ))}
        </section>

        <section style={{ display: "grid", gap: 18 }}>
          {!selectedId || !selectedGroup ? (
            <div style={{ ...styles.panel, minHeight: 250, display: "grid", placeItems: "center", textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 32, marginBottom: 12 }}>▦</div>
                <h2 style={{ fontSize: 19, margin: 0 }}>Choose a permission group</h2>
                <p style={styles.muted}>Select a group from the left or create a new one.</p>
              </div>
            </div>
          ) : (
            <>
              <section style={styles.panel}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ ...styles.muted, letterSpacing: 2 }}>GROUP CONFIGURATION</div>
                    <h2 style={{ margin: "8px 0", fontSize: 22 }}>{selectedGroup.name}</h2>
                    <div style={styles.muted}>Group ID: {selectedGroup.id}</div>
                  </div>
                  <span style={{
                    background: selectedGroup.is_active ? "#edf6e8" : "#fff0ed",
                    color: selectedGroup.is_active ? "#397c42" : "#a33a2e",
                    borderRadius: 20,
                    padding: "7px 12px",
                    fontSize: 11,
                    fontWeight: 700
                  }}>
                    {selectedGroup.is_active ? "ACTIVE" : "INACTIVE"}
                  </span>
                </div>

                <div style={{ marginTop: 22 }}>
                  <label style={styles.label}>GROUP NAME</label>
                  <input style={styles.input} value={groupName} onChange={e => setGroupName(e.target.value)} />

                  <label style={{ ...styles.label, marginTop: 15 }}>DESCRIPTION</label>
                  <textarea
                    style={{ ...styles.input, minHeight: 75, resize: "vertical" }}
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Describe what this group is used for..."
                  />
                </div>

                <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 16 }}>
                  <button className="primary" style={styles.button} disabled={saving} onClick={saveGroupDetails}>
                    Save group details
                  </button>
                  <button
                    className={selectedGroup.is_active ? "danger" : "secondary"}
                    style={styles.button}
                    disabled={saving}
                    onClick={toggleActive}
                  >
                    {selectedGroup.is_active ? "Deactivate group" : "Reactivate group"}
                  </button>
                </div>
              </section>

              <section style={styles.panel}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 19 }}>Group permissions</h2>
                    <p style={styles.muted}>Select the actions members of this group can perform.</p>
                  </div>
                  <strong style={{ color: "#46672d" }}>{permissionIds.length} selected</strong>
                </div>

                <input
                  style={{ ...styles.input, marginTop: 10 }}
                  placeholder="Search pages or actions..."
                  value={permissionSearch}
                  onChange={e => setPermissionSearch(e.target.value)}
                />

                {groupedPermissions.map(page => {
                  const pageIds = page.items.map(item => Number(item.id));
                  const allSelected = pageIds.every(id => permissionIds.includes(id));

                  return (
                    <div className="permission-card" key={page.key}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                        <div>
                          <strong>{page.name}</strong>
                          <div style={styles.muted}>{page.key}</div>
                        </div>
                        <label style={{ fontSize: 12, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={() => togglePage(page.items)}
                          /> Select all
                        </label>
                      </div>

                      {page.items.map(permission => (
                        <label className="permission-row" key={permission.id}>
                          <span style={{ textTransform: "capitalize" }}>
                            {permission.action} {page.name}
                          </span>
                          <input
                            type="checkbox"
                            checked={permissionIds.includes(Number(permission.id))}
                            onChange={() => togglePermission(permission.id)}
                          />
                        </label>
                      ))}
                    </div>
                  );
                })}

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
                  <button className="primary" style={styles.button} disabled={saving || !selectedGroup.is_active} onClick={savePermissions}>
                    {saving ? "Saving..." : "Save group permissions"}
                  </button>
                </div>
              </section>

              <section style={styles.panel}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 19 }}>Group members</h2>
                    <p style={styles.muted}>Choose active user accounts that belong to this group.</p>
                  </div>
                  <strong style={{ color: "#46672d" }}>{userIds.length} selected</strong>
                </div>

                <input
                  style={{ ...styles.input, marginTop: 10 }}
                  placeholder="Search users by name, email or role..."
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                />

                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, marginBottom: 5 }}>
                  <span style={styles.muted}>{filteredUsers.length} users shown</span>
                  <button
                    type="button"
                    onClick={toggleVisibleUsers}
                    style={{ border: 0, background: "none", color: "#426b2d", cursor: "pointer", fontWeight: 700, fontSize: 12 }}
                  >
                    {allVisibleUsersSelected ? "Unselect visible" : "Select visible"}
                  </button>
                </div>

                <div style={{ maxHeight: 330, overflowY: "auto" }}>
                  {filteredUsers.map(user => (
                    <label className="user-row" key={user.id}>
                      <input
                        type="checkbox"
                        checked={userIds.includes(String(user.id))}
                        onChange={() => toggleUser(user.id)}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ fontSize: 13 }}>{user.fullName}</strong>
                        <div style={styles.muted}>{user.email}</div>
                      </div>
                      <span style={{ fontSize: 10, color: "#738071", fontWeight: 700 }}>
                        {user.roleName}
                      </span>
                    </label>
                  ))}
                  {filteredUsers.length === 0 && <p style={styles.muted}>No active users found.</p>}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
                  <button className="primary" style={styles.button} disabled={saving || !selectedGroup.is_active} onClick={saveMembers}>
                    {saving ? "Saving..." : "Save group members"}
                  </button>
                </div>
                <p style={{ ...styles.muted, marginTop: 12 }}>
                  Only active accounts are listed. Individual Deny permissions still override group grants.
                </p>
              </section>
            </>
          )}
        </section>
      </div>

      {showCreate && (
        <div style={{
          position: "fixed",
          inset: 0,
          zIndex: 1000,
          background: "rgba(0,0,0,.48)",
          display: "grid",
          placeItems: "center",
          padding: 18
        }}>
          <form
            onSubmit={createGroup}
            style={{ ...styles.panel, width: "min(480px,100%)", boxShadow: "0 20px 70px rgba(0,0,0,.2)" }}
          >
            <h2 style={{ marginTop: 0 }}>Create permission group</h2>
            <p style={styles.muted}>Create a group first. You can assign permissions and members afterwards.</p>

            <label style={styles.label}>GROUP NAME</label>
            <input
              style={styles.input}
              value={groupName}
              onChange={e => setGroupName(e.target.value)}
              placeholder="e.g. IT Support"
              maxLength={120}
              required
            />

            <label style={{ ...styles.label, marginTop: 16 }}>DESCRIPTION</label>
            <textarea
              style={{ ...styles.input, minHeight: 90 }}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="What is this group responsible for?"
              maxLength={1000}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, marginTop: 20 }}>
              <button type="button" style={{ ...styles.button, background: "#edf0ec", color: "#334" }} onClick={() => setShowCreate(false)}>
                Cancel
              </button>
              <button className="primary" style={styles.button} disabled={saving}>
                {saving ? "Creating..." : "Create group"}
              </button>
            </div>
          </form>
        </div>
      )}
          </div>
        </div>
      </section>
    </main>
  );
}