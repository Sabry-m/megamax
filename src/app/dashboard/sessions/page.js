"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";

export default function SessionsPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [sessions, setSessions] = useState([]);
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
  const [stats, setStats] = useState({
    all: 0,
    active: 0,
    expired: 0,
    revoked: 0,
  });
  const [actionId, setActionId] = useState("");
  const [notice, setNotice] = useState("");

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
        q: search,
        status,
      });

      const requests = ["all", "active", "expired", "revoked"].map(
        async (filter) => {
          const query = new URLSearchParams({
            page: "1",
            limit: "1",
            q: search,
            status: filter,
          });

          const response = await fetch(
            `/api/admin/sessions?${query}`,
            { cache: "no-store" }
          );

          const data = await response.json();

          if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load session statistics.");
          }

          return [filter, data.pagination?.total || 0];
        }
      );

      const [listResponse, statResults] = await Promise.all([
        fetch(`/api/admin/sessions?${params}`, {
          cache: "no-store",
        }),
        Promise.all(requests),
      ]);

      const data = await listResponse.json();

      if (listResponse.status === 401) {
        router.replace("/");
        return;
      }

      if (!listResponse.ok || !data.success) {
        throw new Error(data.message || "Unable to load sessions.");
      }

      setSessions(data.sessions || []);
      setPagination(data.pagination || {
        total: 0,
        totalPages: 0,
        limit: 10,
      });

      setStats(Object.fromEntries(statResults));
    } catch (err) {
      setError(err.message || "Unable to load sessions.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status, router]);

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
      }
    }

    loadUser();
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(loadSessions, 300);
    return () => clearTimeout(timer);
  }, [loadSessions]);

  async function revokeSession(session) {
    const confirmed = window.confirm(
      `Revoke this session belonging to ${session.full_name}?`
    );

    if (!confirmed) return;

    setActionId(session.id);
    setNotice("");
    setError("");

    try {
      const response = await fetch(
        `/api/admin/sessions/${session.id}`,
        { method: "DELETE" }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to revoke session.");
      }

      setNotice("Session revoked successfully.");
      await loadSessions();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId("");
    }
  }

  async function revokeUserSessions(session) {
    const confirmed = window.confirm(
      `Revoke all other sessions belonging to ${session.full_name}? Your current login will be preserved.`
    );

    if (!confirmed) return;

    setActionId(`user-${session.user_id}`);
    setNotice("");
    setError("");

    try {
      const response = await fetch(
        "/api/admin/sessions/revoke-user",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: session.user_id }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to revoke user sessions.");
      }

      setNotice(
        `${data.revokedCount} other session(s) revoked successfully.`
      );

      await loadSessions();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId("");
    }
  }

  function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString();
  }

  function browserName(value) {
    if (!value) return "Unknown device";

    if (/Edg/i.test(value)) return "Microsoft Edge";
    if (/Firefox/i.test(value)) return "Mozilla Firefox";
    if (/Chrome/i.test(value)) return "Google Chrome";
    if (/Safari/i.test(value)) return "Safari";

    return "Other browser";
  }

  function statusLabel(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  return (
    <div className="dashboard-shell">
      <DashboardSidebar user={user} />

      <main className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <span className="header-eyebrow">
              MEGAMAX / SECURITY MANAGEMENT
            </span>
            <h1>Sessions Management</h1>
          </div>

          <div className="header-profile">
            <span className="online-indicator" />
            {user?.fullName || "Loading user..."}
          </div>
        </header>

        <section className="dashboard-content">
          <div className="sessions-heading">
            <div>
              <span className="sessions-eyebrow">
                SECURITY CONTROL CENTER
              </span>
              <h2>Login Sessions</h2>
              <p>
                Monitor active logins, review devices and manage user sessions.
              </p>
            </div>

            <button
              className="sessions-refresh"
              onClick={loadSessions}
              disabled={loading}
            >
              {loading ? "Refreshing..." : "↻ Refresh"}
            </button>
          </div>

          <div className="sessions-stats">
            <div className="sessions-stat-card">
              <span>Total Sessions</span>
              <strong>{stats.all}</strong>
            </div>
            <div className="sessions-stat-card">
              <span>Active Sessions</span>
              <strong className="stat-active">{stats.active}</strong>
            </div>
            <div className="sessions-stat-card">
              <span>Expired Sessions</span>
              <strong>{stats.expired}</strong>
            </div>
            <div className="sessions-stat-card">
              <span>Revoked Sessions</span>
              <strong>{stats.revoked}</strong>
            </div>
          </div>

          <section className="sessions-panel">
            <div className="sessions-panel-heading">
              <div>
                <h3>Session Records</h3>
                <p>Search, review and revoke login sessions.</p>
              </div>
              <span className="sessions-record-count">
                {pagination.total} records
              </span>
            </div>

            <div className="sessions-toolbar">
              <input
                type="search"
                placeholder="Search user, email or IP address..."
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
                <option value="all">All sessions</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="revoked">Revoked</option>
              </select>
            </div>

            {notice && (
              <div className="sessions-notice">{notice}</div>
            )}

            {error && (
              <div className="sessions-error">{error}</div>
            )}

            <div className="sessions-table-wrapper">
              <table className="sessions-table">
                <thead>
                  <tr>
                    <th>USER</th>
                    <th>DEVICE / IP</th>
                    <th>LAST ACTIVITY</th>
                    <th>EXPIRES</th>
                    <th>STATUS</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="6" className="sessions-empty">
                        Loading sessions...
                      </td>
                    </tr>
                  ) : sessions.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="sessions-empty">
                        No sessions found.
                      </td>
                    </tr>
                  ) : (
                    sessions.map((session) => (
                      <tr key={session.id}>
                        <td>
                          <div className="sessions-user">
                            <strong>{session.full_name}</strong>
                            <span>{session.email}</span>
                            <small>User ID: {session.user_id}</small>
                          </div>
                        </td>

                        <td>
                          <div className="sessions-device">
                            <strong>{browserName(session.user_agent)}</strong>
                            <span>IP: {session.ip_address || "Not recorded"}</span>
                          </div>
                        </td>

                        <td>{formatDate(session.last_seen_at)}</td>

                        <td>
                          <div className="sessions-device">
                            <span>Idle: {formatDate(session.idle_expires_at)}</span>
                            <span>Absolute: {formatDate(session.absolute_expires_at)}</span>
                          </div>
                        </td>

                        <td>
                          <span className={`session-status status-${session.session_status}`}>
                            {statusLabel(session.session_status)}
                          </span>
                        </td>

                        <td>
                          <div className="sessions-actions">
                            {session.session_status !== "revoked" && (
                              <>
                                <button
                                  className="session-action revoke"
                                  disabled={!!actionId}
                                  onClick={() => revokeSession(session)}
                                >
                                  {actionId === session.id
                                    ? "Revoking..."
                                    : "Revoke"}
                                </button>

                                <button
                                  className="session-action revoke-all"
                                  disabled={!!actionId}
                                  onClick={() => revokeUserSessions(session)}
                                >
                                  {actionId === `user-${session.user_id}`
                                    ? "Revoking..."
                                    : "Revoke Others"}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="sessions-pagination">
              <span>
                Page {pagination.page || page} of {pagination.totalPages || 1}
                {" · "}
                {pagination.total} sessions
              </span>

              <div>
                <button
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  Previous
                </button>

                <button
                  disabled={
                    loading ||
                    page >= (pagination.totalPages || 1)
                  }
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </section>

          <p className="sessions-security-note">
            Session management is separate from user privileges. Revoking a
            session signs out that login without changing the user's role or
            permissions.
          </p>
        </section>
      </main>
    </div>
  );
}
