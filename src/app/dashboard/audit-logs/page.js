"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function formatDetails(value) {
  if (!value) return "No additional details available.";

  if (typeof value === "object") {
    return JSON.stringify(value, null, 2);
  }

  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return String(value);
  }
}

export default function AuditLogsPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    today: 0,
    actions: 0,
    entities: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [selectedLog, setSelectedLog] = useState(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) params.set("q", search.trim());
      if (action) params.set("action", action);
      if (entity) params.set("entity", entity);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const response = await fetch(
        `/api/admin/audit-logs?${params.toString()}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load audit logs.");
      }

      setLogs(data.logs || data.data || []);
      setStats(data.stats || {
        total: 0,
        today: 0,
        actions: 0,
        entities: 0,
      });
      setPagination(data.pagination || {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
      });
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [page, search, action, entity, from, to, router]);

  useEffect(() => {
    let active = true;

    async function loadUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
        });

        if (!response.ok) {
          router.replace("/");
          return;
        }

        const data = await response.json();

        if (active) {
          setUser(data.user || data);
        }
      } catch {
        router.replace("/");
      }
    }

    loadUser();

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!user) return;

    const timer = setTimeout(() => {
      fetchLogs();
    }, 250);

    return () => clearTimeout(timer);
  }, [user, fetchLogs]);

  function resetFilters() {
    setSearch("");
    setAction("");
    setEntity("");
    setFrom("");
    setTo("");
    setPage(1);
  }

  function changeFilter(setter, value) {
    setter(value);
    setPage(1);
  }

  return (
    <div className="dashboard-shell">
      <DashboardSidebar user={user} />

      <main className="dashboard-main audit-page">
        <div className="audit-header">
          <div>
            <span className="audit-eyebrow">SYSTEM MONITORING</span>
            <h1>Audit Logs</h1>
            <p>
              Review important activities and changes performed across
              the MEGAMAX system.
            </p>
          </div>

          <button
            className="audit-refresh"
            onClick={fetchLogs}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        </div>

        <section className="audit-stats">
          <div className="audit-stat-card">
            <span>Total Activities</span>
            <strong>{stats.total ?? 0}</strong>
            <small>Recorded system activities</small>
          </div>

          <div className="audit-stat-card">
            <span>Today's Activities</span>
            <strong>{stats.today ?? 0}</strong>
            <small>Activities recorded today</small>
          </div>

          <div className="audit-stat-card">
            <span>Action Types</span>
            <strong>{stats.actions ?? 0}</strong>
            <small>Different recorded actions</small>
          </div>

          <div className="audit-stat-card">
            <span>Entity Types</span>
            <strong>{stats.entities ?? 0}</strong>
            <small>Different affected entities</small>
          </div>
        </section>

        <section className="audit-panel">
          <div className="audit-panel-heading">
            <div>
              <h2>Activity History</h2>
              <p>Search and review recorded system events.</p>
            </div>
            <span className="audit-readonly">READ ONLY</span>
          </div>

          <div className="audit-filters">
            <input
              type="search"
              placeholder="Search user, action, IP, description..."
              value={search}
              onChange={(e) => changeFilter(setSearch, e.target.value)}
            />

            <select
              value={action}
              onChange={(e) => changeFilter(setAction, e.target.value)}
            >
              <option value="">All actions</option>
              <option value="CREATE">CREATE</option>
              <option value="UPDATE">UPDATE</option>
              <option value="DELETE">DELETE</option>
              <option value="LOGIN">LOGIN</option>
              <option value="LOGOUT">LOGOUT</option>
              <option value="PASSWORD_CHANGED">PASSWORD_CHANGED</option>
            </select>

            <select
              value={entity}
              onChange={(e) => changeFilter(setEntity, e.target.value)}
            >
              <option value="">All entities</option>
              <option value="users">users</option>
              <option value="roles">roles</option>
              <option value="permissions">permissions</option>
              <option value="permission_groups">permission_groups</option>
              <option value="sessions">sessions</option>
              <option value="security_settings">security_settings</option>
            </select>

            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => changeFilter(setFrom, e.target.value)}
            />

            <input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(e) => changeFilter(setTo, e.target.value)}
            />

            <button className="audit-reset" onClick={resetFilters}>
              Reset
            </button>
          </div>

          {error && <div className="audit-error">{error}</div>}

          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>ACTOR</th>
                  <th>ACTION</th>
                  <th>ENTITY</th>
                  <th>DESCRIPTION</th>
                  <th>IP ADDRESS</th>
                  <th>DATE &amp; TIME</th>
                  <th>DETAILS</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="audit-empty">
                      Loading audit logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="audit-empty">
                      No audit records found.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td className="audit-id">#{log.id}</td>

                      <td>
                        <strong>{log.actor_name || "System"}</strong>
                        <small className="audit-subtext">
                          {log.actor_email || "—"}
                        </small>
                      </td>

                      <td>
                        <span className="audit-action">
                          {log.action || "—"}
                        </span>
                      </td>

                      <td>
                        <strong>{log.entity_type || "—"}</strong>
                        <small className="audit-subtext">
                          {log.entity_id ? `ID: ${log.entity_id}` : ""}
                        </small>
                      </td>

                      <td className="audit-description">
                        {log.description || "—"}
                      </td>

                      <td>{log.ip_address || "—"}</td>

                      <td>{formatDate(log.created_at)}</td>

                      <td>
                        <button
                          className="audit-view-button"
                          onClick={() => setSelectedLog(log)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="audit-pagination">
            <span>
              Showing {logs.length} of {pagination.total ?? 0} records
            </span>

            <div>
              <button
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>

              <span>
                Page {pagination.page ?? page} of{" "}
                {pagination.totalPages ?? 1}
              </span>

              <button
                disabled={
                  page >= (pagination.totalPages || 1) || loading
                }
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {selectedLog && (
          <div
            className="audit-modal-backdrop"
            onClick={() => setSelectedLog(null)}
          >
            <div
              className="audit-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="audit-modal-header">
                <div>
                  <span className="audit-eyebrow">ACTIVITY RECORD</span>
                  <h2>Audit Log #{selectedLog.id}</h2>
                </div>

                <button
                  className="audit-modal-close"
                  onClick={() => setSelectedLog(null)}
                  aria-label="Close details"
                >
                  ×
                </button>
              </div>

              <div className="audit-detail-grid">
                <div>
                  <span>Actor</span>
                  <strong>
                    {selectedLog.actor_name || "System"}
                  </strong>
                  <small>{selectedLog.actor_email || "—"}</small>
                </div>

                <div>
                  <span>Target User</span>
                  <strong>
                    {selectedLog.target_name || "—"}
                  </strong>
                  <small>{selectedLog.target_email || ""}</small>
                </div>

                <div>
                  <span>Action</span>
                  <strong>{selectedLog.action || "—"}</strong>
                </div>

                <div>
                  <span>Entity</span>
                  <strong>{selectedLog.entity_type || "—"}</strong>
                  <small>{selectedLog.entity_id || ""}</small>
                </div>

                <div>
                  <span>IP Address</span>
                  <strong>{selectedLog.ip_address || "—"}</strong>
                </div>

                <div>
                  <span>Date &amp; Time</span>
                  <strong>{formatDate(selectedLog.created_at)}</strong>
                </div>
              </div>

              <div className="audit-detail-description">
                <span>Description</span>
                <p>{selectedLog.description || "No description."}</p>
              </div>

              <div className="audit-json-section">
                <span>Additional Details</span>
                <pre>{formatDetails(selectedLog.details)}</pre>
              </div>

              <div className="audit-modal-footer">
                <button onClick={() => setSelectedLog(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

