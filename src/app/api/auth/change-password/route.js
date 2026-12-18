
import "server-only";

import argon2 from "argon2";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";

function validatePassword(password, settings) {
  const errors = [];

  const minimum = Number(settings.password_min_length);

  if (password.length < minimum) {
    errors.push(`Minimum ${minimum} characters required.`);
  }

  if (settings.require_uppercase && !/[A-Z]/.test(password)) {
    errors.push("At least one uppercase letter is required.");
  }

  if (settings.require_lowercase && !/[a-z]/.test(password)) {
    errors.push("At least one lowercase letter is required.");
  }

  if (settings.require_number && !/[0-9]/.test(password)) {
    errors.push("At least one number is required.");
  }

  if (settings.require_special && !/[^A-Za-z0-9]/.test(password)) {
    errors.push("At least one special character is required.");
  }

  return errors;
}

export async function POST(request) {
  const user = await getCurrentUser();

  if (!user) {
    return Response.json(
      { success: false, message: "Please log in first." },
      { status: 401 }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, message: "Invalid request." },
      { status: 400 }
    );
  }

  const currentPassword =
    typeof body?.currentPassword === "string"
      ? body.currentPassword
      : "";

  const newPassword =
    typeof body?.newPassword === "string"
      ? body.newPassword
      : "";

  if (!currentPassword || !newPassword) {
    return Response.json(
      { success: false, message: "Both passwords are required." },
      { status: 400 }
    );
  }

  if (newPassword.length > 128) {
    return Response.json(
      { success: false, message: "New password is too long." },
      { status: 400 }
    );
  }

  const db = getDb();
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [users] = await connection.execute(
      `SELECT password_hash, status
       FROM users
       WHERE id = ?
       FOR UPDATE`,
      [user.id]
    );

    if (!users.length || users[0].status !== "active") {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Account is unavailable." },
        { status: 403 }
      );
    }

    const passwordMatches = await argon2.verify(
      users[0].password_hash,
      currentPassword
    );

    if (!passwordMatches) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Current password is incorrect." },
        { status: 400 }
      );
    }

    const [settingsRows] = await connection.execute(
      `SELECT password_min_length, require_uppercase,
              require_lowercase, require_number, require_special
       FROM security_settings
       WHERE id = 1`
    );

    const settings = settingsRows[0];

    if (!settings) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Security settings are missing." },
        { status: 500 }
      );
    }

    const errors = validatePassword(newPassword, settings);

    if (errors.length) {
      await connection.rollback();

      return Response.json(
        {
          success: false,
          message: "New password does not meet security requirements.",
          errors,
        },
        { status: 400 }
      );
    }

    const samePassword = await argon2.verify(
      users[0].password_hash,
      newPassword
    );

    if (samePassword) {
      await connection.rollback();

      return Response.json(
        {
          success: false,
          message: "Choose a password different from your current password.",
        },
        { status: 400 }
      );
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
    });

    await connection.execute(
      `UPDATE users
       SET password_hash = ?,
           must_change_password = 0,
           password_changed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [passwordHash, user.id]
    );

    // Revoke all other sessions, retaining the current session.
    await connection.execute(
      `UPDATE sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = ?
         AND id <> ?
         AND revoked_at IS NULL`,
      [user.id, user.session_id]
    );

    await connection.execute(
      `INSERT INTO audit_logs
       (actor_user_id, target_user_id, action,
        entity_type, entity_id, description)
       VALUES (?, ?, 'PASSWORD_CHANGED', 'user', ?,
               'User changed their password.')`,
      [user.id, user.id, String(user.id)]
    );

    await connection.commit();

    return Response.json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (error) {
    await connection.rollback();

    console.error(
      "Password change failed:",
      error.code || "UNKNOWN"
    );

    return Response.json(
      { success: false, message: "Unable to change password." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
