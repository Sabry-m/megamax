
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";
export default function UsersPage() {
  const router = useRouter();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 0,
    limit: 10,
  });

  const [currentUser, setCurrentUser] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    username: "",
    password: "",
    roleId: "4",
  });

  const [editForm, setEditForm] = useState({
    id: "",
    fullName: "",
    email: "",
    username: "",
    roleId: "4",
  });

  const isOwner = currentUser?.roleCode === "OWNER";
  const canCreateUsers =
    isOwner || currentUser?.roleCode === "ADMIN";

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
        q: search,
        status,
      });

      const response = await fetch(`/api/admin/users?${params}`, {
        cache: "no-store",
      });

      const data = await response.json();

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load users.");
      }

      setUsers(data.users || []);

      setPagination(
        data.pagination || {
          total: 0,
          totalPages: 0,
          limit: 10,
        }
      );
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status, router]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 300);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  useEffect(() => {
    async function loadCurrentUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
        });

        const data = await response.json();

        if (response.ok && data.authenticated) {
          setCurrentUser(data.user);
        }
      } catch {
        // User listing handles authentication errors.
      }
    }

    loadCurrentUser();
  }, []);

  function roleOptions() {
    if (isOwner) {
      return [
        { id: "2", name: "Administrator" },
        { id: "3", name: "Manager" },
        { id: "4", name: "Staff" },
      ];
    }

    return [
      { id: "3", name: "Manager" },
      { id: "4", name: "Staff" },
    ];
  }

  function getRoleId(user) {
    if (user.roleId != null) {
      return String(user.roleId);
    }

    if (user.role_id != null) {
      return String(user.role_id);
    }

    const roleIds = {
      Owner: "1",
      Administrator: "2",
      Manager: "3",
      Staff: "4",
    };

    return roleIds[user.roleName] || "4";
  }

  function isProtectedUser(user) {
    return (
      Boolean(user.isProtected ?? user.is_protected) ||
      user.roleName === "Owner" ||
      user.roleCode === "OWNER" ||
      user.role_code === "OWNER"
    );
  }

  function openCreateForm() {
    setForm({
      fullName: "",
      email: "",
      username: "",
      password: "",
      roleId: "4",
    });

    setFormError("");
    setShowForm(true);
  }

  async function createUser(event) {
    event.preventDefault();

    setSaving(true);
    setFormError("");

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          roleId: Number(form.roleId),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to create user.");
      }

      setShowForm(false);
      setPage(1);
      setSearch("");
      setStatus("all");

      await loadUsers();
    } catch (err) {
      setFormError(err.message || "Unable to create user.");
    } finally {
      setSaving(false);
    }
  }

  function openEditForm(user) {
    if (!isOwner) {
      setError("Only the Owner can edit user accounts.");
      return;
    }

    if (isProtectedUser(user)) {
      setError("The protected Owner account cannot be edited.");
      return;
    }

    setEditForm({
      id: user.id,
      fullName: user.fullName || "",
      email: user.email || "",
      username: user.username || "",
      roleId: getRoleId(user),
    });

    setFormError("");
    setError("");
    setShowEditForm(true);
  }

  async function updateUser(event) {
    event.preventDefault();

    if (!isOwner) {
      setFormError("Only the Owner can edit user accounts.");
      return;
    }

    setSaving(true);
    setFormError("");

    try {
      const response = await fetch(
        `/api/admin/users/${editForm.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fullName: editForm.fullName.trim(),
            email: editForm.email.trim(),
            username: editForm.username.trim(),
            roleId: Number(editForm.roleId),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to update user.");
      }

      setShowEditForm(false);
      await loadUsers();
    } catch (err) {
      setFormError(err.message || "Unable to update user.");
    } finally {
      setSaving(false);
    }
  }

  async function changeUserStatus(user) {
    if (!isOwner) {
      setError("Only the Owner can change user account status.");
      return;
    }

    if (isProtectedUser(user)) {
      setError("The protected Owner account cannot be deactivated.");
      return;
    }

    const nextStatus =
      user.status === "active" ? "inactive" : "active";

    const action =
      nextStatus === "inactive" ? "deactivate" : "reactivate";

    const confirmed = window.confirm(
      `Are you sure you want to ${action} ${user.fullName}?`
    );

    if (!confirmed) return;

    setError("");

    try {
      const response = await fetch(
        `/api/admin/users/${user.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: nextStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || `Unable to ${action} this account.`
        );
      }

      await loadUsers();
    } catch (err) {
      setError(err.message || "Unable to change account status.");
    }
  }

  async function deleteUser(user) {
    if (!isOwner) {
      setError("Only the Owner can delete user accounts.");
      return;
    }

    if (isProtectedUser(user)) {
      setError("The protected Owner account cannot be deleted.");
      return;
    }

    const confirmed = window.confirm(
      `PERMANENTLY DELETE ${user.fullName} (${user.email})? This action cannot be undone.`
    );

    if (!confirmed) return;

    setError("");

    try {
      const response = await fetch(
        `/api/admin/users/${user.id}`,
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to delete this account.");
      }

      await loadUsers();
    } catch (err) {
      setError(err.message || "Unable to delete user account.");
    }
  }
  const statusClass = (value) =>
    `user-status status-${value}`;

  return (
    <div className="dashboard-shell">
      <DashboardSidebar user={currentUser} />
      <main className="dashboard-main users-page">
      <header className="users-header">
        <div>
          <span className="users-eyebrow">
            MANAGEMENT / USER MANAGEMENT
          </span>

          <h1>User Management</h1>

          <p>Manage accounts, roles and user access.</p>
        </div>

        {canCreateUsers && (
          <button
            className="create-user-button"
            onClick={openCreateForm}
          >
            + Create New User
          </button>
        )}
      </header>

      <section className="users-statistics">
        <div className="user-stat-card">
          <span>Total Accounts</span>
          <strong>{pagination.total}</strong>
        </div>

        <div className="user-stat-card">
          <span>Displayed Accounts</span>
          <strong>{users.length}</strong>
        </div>

        <div className="user-stat-card">
          <span>Current Page</span>
          <strong>{page}</strong>
        </div>
      </section>

      <section className="users-panel">
        <div className="users-panel-heading">
          <div>
            <h2>All Users</h2>
            <p>Search and manage registered accounts.</p>
          </div>
        </div>

        <div className="users-toolbar">
          <input
            type="search"
            placeholder="Search name, email or username..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />

          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {error && (
          <div className="users-error">{error}</div>
        )}

        <div className="users-table-wrapper">
          <table className="users-table">
            <thead>
              <tr>
                <th>USER</th>
                <th>USERNAME</th>
                <th>ROLE</th>
                <th>STATUS</th>
                <th>LAST LOGIN</th>
                <th>ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" className="users-empty">
                    Loading user accounts...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan="6" className="users-empty">
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const protectedUser = isProtectedUser(user);

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="table-user">
                          <div className="table-avatar">
                            {(user.fullName || "?")
                              .charAt(0)
                              .toUpperCase()}
                          </div>

                          <div>
                            <strong>{user.fullName}</strong>
                            <span>{user.email}</span>
                          </div>
                        </div>
                      </td>

                      <td>{user.username || "â€”"}</td>

                      <td>
                        <span className="user-role">
                          {user.roleName}
                        </span>
                      </td>

                      <td>
                        <span className={statusClass(user.status)}>
                          {user.status}
                        </span>
                      </td>

                      <td>
                        {user.lastLoginAt
                          ? new Date(
                              user.lastLoginAt
                            ).toLocaleString()
                          : "Never"}
                      </td>

                      <td>
                        <div className="user-row-actions">
                          {isOwner && !protectedUser && (
                            <>
                              <button
                                type="button"
                                className="user-action-button"
                                onClick={() => openEditForm(user)}
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                className="user-action-button"
                                onClick={() => changeUserStatus(user)}
                              >
                                {user.status === "active"
                                  ? "Deactivate"
                                  : "Reactivate"}
                              </button>
                              <button
                                type="button"
                                className="user-action-button user-delete-button"
                                onClick={() => deleteUser(user)}
                              >
                                Delete
                              </button>
                            </>
                          )}

                          {protectedUser && (
                            <span className="user-role">
                              Protected
                            </span>
                          )}

                          {!isOwner && !protectedUser && (
                            <span>â€”</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="users-pagination">
          <span>
            Showing {users.length} of {pagination.total} accounts
          </span>

          <div>
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>

            <strong>{page}</strong>

            <button
              disabled={
                page >= pagination.totalPages || loading
              }
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {showForm && (
        <div className="user-modal-backdrop">
          <section className="user-modal">
            <div className="user-modal-heading">
              <div>
                <span>USER MANAGEMENT</span>
                <h2>Create New User</h2>
              </div>

              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close"
              >
                Ã—
              </button>
            </div>

            <form onSubmit={createUser}>
              <label>Full Name</label>

              <input
                required
                maxLength={150}
                value={form.fullName}
                onChange={(event) =>
                  setForm({
                    ...form,
                    fullName: event.target.value,
                  })
                }
                placeholder="Enter full name"
              />

              <label>Email Address</label>

              <input
                required
                type="email"
                maxLength={190}
                value={form.email}
                onChange={(event) =>
                  setForm({
                    ...form,
                    email: event.target.value,
                  })
                }
                placeholder="Enter email address"
              />

              <label>Username</label>

              <input
                maxLength={80}
                value={form.username}
                onChange={(event) =>
                  setForm({
                    ...form,
                    username: event.target.value,
                  })
                }
                placeholder="Enter username (optional)"
              />

              <label>Temporary Password</label>

              <input
                required
                type="password"
                maxLength={128}
                value={form.password}
                onChange={(event) =>
                  setForm({
                    ...form,
                    password: event.target.value,
                  })
                }
                placeholder="Enter a secure password"
              />

              <label>Assign Role</label>

              <select
                value={form.roleId}
                onChange={(event) =>
                  setForm({
                    ...form,
                    roleId: event.target.value,
                  })
                }
              >
                {roleOptions().map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>

              {formError && (
                <div className="users-error">{formError}</div>
              )}

              <div className="user-modal-actions">
                <button
                  type="button"
                  className="cancel-user-button"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="create-user-button"
                  disabled={saving}
                >
                  {saving ? "Creating..." : "Create User"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showEditForm && (
        <div className="user-modal-backdrop">
          <section className="user-modal">
            <div className="user-modal-heading">
              <div>
                <span>USER MANAGEMENT</span>
                <h2>Edit User</h2>
              </div>

              <button
                type="button"
                onClick={() => setShowEditForm(false)}
                aria-label="Close"
              >
                Ã—
              </button>
            </div>

            <form onSubmit={updateUser}>
              <label>Full Name</label>

              <input
                required
                maxLength={150}
                value={editForm.fullName}
                onChange={(event) =>
                  setEditForm({
                    ...editForm,
                    fullName: event.target.value,
                  })
                }
                placeholder="Enter full name"
              />

              <label>Email Address</label>

              <input
                required
                type="email"
                maxLength={190}
                value={editForm.email}
                onChange={(event) =>
                  setEditForm({
                    ...editForm,
                    email: event.target.value,
                  })
                }
                placeholder="Enter email address"
              />

              <label>Username</label>

              <input
                maxLength={80}
                value={editForm.username}
                onChange={(event) =>
                  setEditForm({
                    ...editForm,
                    username: event.target.value,
                  })
                }
                placeholder="Enter username"
              />

              <label>Assign Role</label>

              <select
                required
                value={editForm.roleId}
                onChange={(event) =>
                  setEditForm({
                    ...editForm,
                    roleId: event.target.value,
                  })
                }
              >
                {roleOptions().map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>

              {formError && (
                <div className="users-error">{formError}</div>
              )}

              <div className="user-modal-actions">
                <button
                  type="button"
                  className="cancel-user-button"
                  onClick={() => setShowEditForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="create-user-button"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
        </main>
    </div>
  );
}




