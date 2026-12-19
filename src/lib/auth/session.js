
import "server-only";

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";

const COOKIE_NAME = "megamax_session";
const VALID_ACTIONS = ["view", "create", "edit", "delete"];

export function generateSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function setSessionCookie(token, maxAge) {
  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function createSession(userId, token) {
  const db = getDb();

  const [settingsRows] = await db.execute(
    `SELECT idle_timeout_minutes, absolute_timeout_hours,
            max_active_sessions
     FROM security_settings WHERE id = 1`
  );

  const settings = settingsRows[0];

  if (!settings) {
    throw new Error("Security settings are missing.");
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await connection.execute(
      "SELECT id FROM users WHERE id = ? FOR UPDATE",
      [userId]
    );

    const [activeSessions] = await connection.execute(
      `SELECT id FROM sessions
       WHERE user_id = ?
       AND revoked_at IS NULL
       AND idle_expires_at > CURRENT_TIMESTAMP
       AND absolute_expires_at > CURRENT_TIMESTAMP
       ORDER BY created_at ASC
       FOR UPDATE`,
      [userId]
    );

    const excess =
      activeSessions.length -
      Number(settings.max_active_sessions) + 1;

    if (excess > 0) {
      for (const session of activeSessions.slice(0, excess)) {
        await connection.execute(
          `UPDATE sessions
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [session.id]
        );
      }
    }

    const sessionId = crypto.randomUUID();

    await connection.execute(
      `INSERT INTO sessions
       (id, user_id, token_hash, last_seen_at,
        idle_expires_at, absolute_expires_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP,
        DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE),
        DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? HOUR))`,
      [
        sessionId,
        userId,
        hashSessionToken(token),
        Number(settings.idle_timeout_minutes),
        Number(settings.absolute_timeout_hours),
      ]
    );

    await connection.commit();
    return sessionId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) return null;

  const db = getDb();

  const [rows] = await db.execute(
    `SELECT
       u.id, u.full_name, u.email, u.status,
       u.must_change_password,
       r.name AS role_name,
       r.code AS role_code,
       s.id AS session_id
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.idle_expires_at > CURRENT_TIMESTAMP
       AND s.absolute_expires_at > CURRENT_TIMESTAMP
       AND u.status = 'active'
     LIMIT 1`,
    [hashSessionToken(token)]
  );

  if (!rows.length) return null;

  const user = rows[0];

  const [settings] = await db.execute(
    `SELECT idle_timeout_minutes
     FROM security_settings WHERE id = 1`
  );

  const idleMinutes =
    Number(settings[0]?.idle_timeout_minutes || 30);

  await db.execute(
    `UPDATE sessions
     SET last_seen_at = CURRENT_TIMESTAMP,
         idle_expires_at = LEAST(
           DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE),
           absolute_expires_at
         )
     WHERE id = ?`,
    [idleMinutes, user.session_id]
  );

  return user;
}

export async function requirePermission(pageKey, action = "view") {
  const user = await getCurrentUser();

  if (!user) {
    return { authorized: false, status: 401, user: null };
  }

  if (!VALID_ACTIONS.includes(action)) {
    return { authorized: false, status: 400, user };
  }

  // Owner has full system access.
  if (user.role_code === "OWNER") {
    return { authorized: true, status: 200, user };
  }

  const db = getDb();

  const [rows] = await db.execute(
    `SELECT
       CASE
         WHEN up.effect IS NOT NULL THEN up.effect

         WHEN EXISTS (
           SELECT 1
           FROM user_groups ug
           INNER JOIN permission_groups pg
             ON pg.id = ug.group_id
            AND pg.is_active = 1
           INNER JOIN group_permissions gp
             ON gp.group_id = ug.group_id
           WHERE ug.user_id = ?
             AND gp.permission_id = pm.id
         ) THEN 'allow'

         WHEN EXISTS (
           SELECT 1
           FROM role_permissions rp
           WHERE rp.role_id = ?
             AND rp.permission_id = pm.id
         ) THEN 'allow'

         ELSE 'deny'
       END AS permission_effect

     FROM pages pg
     INNER JOIN permissions pm
       ON pm.page_id = pg.id
      AND pm.action = ?

     LEFT JOIN user_permissions up
       ON up.permission_id = pm.id
      AND up.user_id = ?

     WHERE pg.page_key = ?
       AND pg.is_active = 1
     LIMIT 1`,
    [
      user.id,
      user.id,
      action,
      user.id,
      pageKey,
    ]
  );

  const allowed = rows[0]?.permission_effect === "allow";

  return {
    authorized: allowed,
    status: allowed ? 200 : 403,
    user,
  };
}

