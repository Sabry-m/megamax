"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(data.message || "Unable to sign in.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-background-glow" />

      <header className="login-header">
        <a href="/" className="brand">
          <span className="brand-symbol">M</span>
          <span className="brand-name">MEGA<span>MAX</span></span>
        </a>

        <span className="system-label">
          MANAGEMENT SYSTEM <span className="status-dot" />
        </span>
      </header>

      <section className="login-content">
        <div className="login-intro">
          <div className="eyebrow">
            <span /> SECURE ADMINISTRATION PORTAL
          </div>

          <h1>
            Manage everything.
            <br />
            <span>One powerful system.</span>
          </h1>

          <p>
            Welcome to MEGAMAX V2. Access your management
            workspace through your secure account.
          </p>

          <div className="login-features">
            <div>
              <span className="feature-icon">01</span>
              <span>Centralized management</span>
            </div>
            <div>
              <span className="feature-icon">02</span>
              <span>Role-based access control</span>
            </div>
            <div>
              <span className="feature-icon">03</span>
              <span>Advanced security</span>
            </div>
          </div>
        </div>

        <div className="login-card">
          <div className="card-heading">
            <div className="card-icon">M</div>
            <span className="secure-label">SECURE SIGN IN</span>
          </div>

          <h2>Welcome back</h2>
          <p className="card-description">
            Enter your account details to continue.
          </p>

          <form onSubmit={handleLogin}>
            <label htmlFor="email">Email address</label>

            <input
              id="email"
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
            />

            <div className="password-label">
              <label htmlFor="password">Password</label>
            </div>

            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="show-password"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? "HIDE" : "SHOW"}
              </button>
            </div>

            {error && (
              <div className="login-error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="login-button"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in to MEGAMAX"}
              <span>→</span>
            </button>
          </form>

          <div className="login-security">
            <span>◆</span>
            Protected by secure authentication
          </div>
        </div>
      </section>

      <footer className="login-footer">
        <span>© 2026 MEGAMAX V2. All rights reserved.</span>
        <span>SECURE MANAGEMENT PLATFORM</span>
      </footer>
    </main>
  );
}

