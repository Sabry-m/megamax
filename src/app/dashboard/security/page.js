"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";

const DEFAULT_SETTINGS = {
  idle_timeout_minutes: 30,
  absolute_timeout_hours: 12,
  max_active_sessions: 3,
  lockout_threshold: 5,
  lockout_minutes: 15,
  password_min_length: 12,
  require_uppercase: true,
  require_lowercase: true,
  require_number: true,
  require_special: true,
};

export default function SecurityPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/security", {
        cache: "no-store",
      });

      const data = await response.json();

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (response.status === 403) {
        setError("You do not have permission to view Security Settings.");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load settings.");
      }

      setSettings(data.settings);
    } catch (err) {
      setError(err.message || "Unable to load security settings.");
    } finally {
      setLoading(false);
    }
  }, [router]);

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
    loadSettings();
  }, [router, loadSettings]);

  function updateNumber(field, value) {
    setSettings((current) => ({
      ...current,
      [field]: value === "" ? "" : Number(value),
    }));
  }

  function updateBoolean(field, value) {
    setSettings((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveSettings(event) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/security", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(settings),
      });

      const data = await response.json();

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to save settings.");
      }

      setSettings(data.settings);
      setNotice("Security settings saved successfully.");
    } catch (err) {
      setError(err.message || "Unable to save security settings.");
    } finally {
      setSaving(false);
    }
  }

  function NumberField({ label, description, field, min, max }) {
    return (
      <label className="security-field">
        <span className="security-field-title">{label}</span>
        <span className="security-field-description">{description}</span>
        <input
          type="number"
          min={min}
          max={max}
          step="1"
          required
          value={settings[field]}
          onChange={(event) => updateNumber(field, event.target.value)}
        />
        <small>Allowed range: {min}–{max}</small>
      </label>
    );
  }

  function ToggleField({ label, description, field }) {
    return (
      <label className="security-toggle">
        <span>
          <strong>{label}</strong>
          <small>{description}</small>
        </span>
        <input
          type="checkbox"
          checked={settings[field]}
          onChange={(event) => updateBoolean(field, event.target.checked)}
        />
      </label>
    );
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
            <h1>Security Settings</h1>
          </div>

          <div className="header-profile">
            <span className="online-indicator" />
            {user?.fullName || "Loading user..."}
          </div>
        </header>

        <section className="dashboard-content">
          <div className="security-heading">
            <div>
              <span className="security-eyebrow">
                SYSTEM CONFIGURATION
              </span>
              <h2>Security Control Center</h2>
              <p>
                Configure session protection, login security and password policies.
              </p>
            </div>

            <button
              type="button"
              className="security-refresh"
              onClick={loadSettings}
              disabled={loading || saving}
            >
              {loading ? "Loading..." : "Refresh Settings"}
            </button>
          </div>

          {notice && (
            <div className="security-notice">{notice}</div>
          )}

          {error && (
            <div className="security-error">{error}</div>
          )}

          {loading ? (
            <div className="security-panel">
              Loading security settings...
            </div>
          ) : (
            <form onSubmit={saveSettings}>
              <section className="security-panel">
                <div className="security-panel-heading">
                  <div>
                    <h3>Session Security</h3>
                    <p>Control how long users remain signed in.</p>
                  </div>
                </div>

                <div className="security-fields">
                  <NumberField
                    label="Idle Timeout"
                    description="Minutes of inactivity before a session expires."
                    field="idle_timeout_minutes"
                    min={1}
                    max={1440}
                  />

                  <NumberField
                    label="Absolute Session Timeout"
                    description="Maximum lifetime of a login session in hours."
                    field="absolute_timeout_hours"
                    min={1}
                    max={168}
                  />

                  <NumberField
                    label="Maximum Active Sessions"
                    description="Maximum simultaneous active sessions per user."
                    field="max_active_sessions"
                    min={1}
                    max={20}
                  />
                </div>
              </section>

              <section className="security-panel">
                <div className="security-panel-heading">
                  <div>
                    <h3>Login Protection</h3>
                    <p>Protect accounts against repeated failed login attempts.</p>
                  </div>
                </div>

                <div className="security-fields">
                  <NumberField
                    label="Failed Login Threshold"
                    description="Failed attempts allowed during the lockout window."
                    field="lockout_threshold"
                    min={1}
                    max={20}
                  />

                  <NumberField
                    label="Lockout Duration"
                    description="Duration of the failed-login lockout in minutes."
                    field="lockout_minutes"
                    min={1}
                    max={1440}
                  />
                </div>
              </section>

              <section className="security-panel">
                <div className="security-panel-heading">
                  <div>
                    <h3>Password Policy</h3>
                    <p>Set minimum password length and complexity requirements.</p>
                  </div>
                </div>

                <div className="security-fields">
                  <NumberField
                    label="Minimum Password Length"
                    description="Minimum number of characters required."
                    field="password_min_length"
                    min={8}
                    max={128}
                  />
                </div>

                <div className="security-toggle-list">
                  <ToggleField
                    label="Require Uppercase"
                    description="At least one uppercase letter (A–Z)."
                    field="require_uppercase"
                  />

                  <ToggleField
                    label="Require Lowercase"
                    description="At least one lowercase letter (a–z)."
                    field="require_lowercase"
                  />

                  <ToggleField
                    label="Require Number"
                    description="At least one numeric character (0–9)."
                    field="require_number"
                  />

                  <ToggleField
                    label="Require Special Character"
                    description="At least one special character."
                    field="require_special"
                  />
                </div>
              </section>

              <div className="security-actions">
                <button
                  type="button"
                  className="security-cancel"
                  onClick={loadSettings}
                  disabled={saving}
                >
                  Discard Changes
                </button>

                <button
                  type="submit"
                  className="security-save"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Security Settings"}
                </button>
              </div>
            </form>
          )}

          <p className="security-footer-note">
            Security changes are recorded in the system audit log.
            Password policy enforcement will be connected to account
            creation and password changes in the next development step.
          </p>
        </section>
      </main>
    </div>
  );
}
