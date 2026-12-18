import "server-only";

import argon2 from "argon2";
import { getDb } from "@/lib/db";
import {
  generateSessionToken,
  createSession,
  setSessionCookie,
} from "@/lib/auth/session";

export async function POST(request) {
  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, message: "Invalid request." },
      { status: 400 }
    );
  }

  const email =
    typeof body?.email === "string"
      ? body.email.trim().toLowerCase()
      : "";

  const password =
    typeof body?.password === "string"
      ? body.password
      : "";

  if (!email || !password || email.length > 190) {
    return Response.json(
      { success: false, message: "Email and password are required." },
      { status: 400 }
    );
  }

  const db = getDb();
  const connection = await db.getConnection();

  try {
    const [settingsRows] = await connection.execute(
      `SELECT lockout_threshold, lockout_minutes,
              absolute_timeout_hours
       FROM security_settings
       WHERE id = 1`
    );

    const settings = settingsRows[0];

    if (!settings) {
      return Response.json(
        { success: false, message: "Security settings are missing." },
        { status: 500 }
      );
    }

    const threshold = Number(settings.lockout_threshold);
    const lockoutMinutes = Number(settings.lockout_minutes);
    const absoluteTimeoutHours =
      Number(settings.absolute_timeout_hours);

    const [users] = await connection.execute(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.password_hash,
         u.status,
         u.must_change_password,
         r.name AS role_name,
         r.code AS role_code
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.email = ?
       LIMIT 1`,
      [email]
    );

    const user = users[0];

    if (
      user?.status === "suspended" ||
      user?.status === "inactive"
    ) {
      return Response.json(
        {
          success: false,
          message: "Unable to sign in. Contact an administrator.",
        },
        { status: 403 }
      );
    }

    if (user) {
      const [recentFailures] = await connection.execute(
        `SELECT COUNT(*) AS total
         FROM login_attempts
         WHERE user_id = ?
           AND success = 0
           AND attempted_at >= DATE_SUB(
             CURRENT_TIMESTAMP,
             INTERVAL ? MINUTE
           )`,
        [user.id, lockoutMinutes]
      );

      if (Number(recentFailures[0].total) >= threshold) {
        return Response.json(
          {
            success: false,
            message: "Too many failed attempts. Try again later.",
          },
          { status: 429 }
        );
      }
    }

    const passwordValid = user
      ? await argon2.verify(user.password_hash, password)
      : false;

    const clientIp =
      request.headers
        .get("x-forwarded-for")
        ?.split(",")[0]
        ?.trim() || null;

    await connection.execute(
      `INSERT INTO login_attempts
       (user_id, email, ip_address, success, attempted_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [user?.id || null, email, clientIp, passwordValid]
    );

    if (!user || !passwordValid) {
      return Response.json(
        {
          success: false,
          message: "Invalid email or password.",
        },
        { status: 401 }
      );
    }

    if (user.status !== "active") {
      return Response.json(
        {
          success: false,
          message: "This account is not active.",
        },
        { status: 403 }
      );
    }

    const token = generateSessionToken();

    await createSession(user.id, token);

    await setSessionCookie(
      token,
      absoluteTimeoutHours * 60 * 60
    );

    await connection.execute(
      `UPDATE users
       SET last_login_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [user.id]
    );

    await connection.execute(
      `INSERT INTO audit_logs
       (actor_user_id, target_user_id, action,
        entity_type, entity_id, description, ip_address)
       VALUES (?, ?, 'LOGIN', 'user', ?,
               'User signed in successfully.', ?)`,
      [
        user.id,
        user.id,
        String(user.id),
        clientIp,
      ]
    );

    return Response.json({
      success: true,
      message: "Login successful.",
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role_name,
        roleCode: user.role_code,
        mustChangePassword: Boolean(
          user.must_change_password
        ),
      },
    });
  } catch (error) {
    console.error(
      "Login failed:",
      error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to sign in right now.",
      },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
