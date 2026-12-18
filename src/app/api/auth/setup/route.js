
import "server-only";

import crypto from "node:crypto";
import argon2 from "argon2";
import { getDb } from "@/lib/db";

function validSetupSecret(provided, expected) {
  if (!provided || !expected) return false;

  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

function validatePassword(password, settings) {
  const errors = [];
  const minimum = Number(settings.password_min_length);

  if (password.length < minimum) {
    errors.push(`Password must contain at least ${minimum} characters.`);
  }

  if (settings.require_uppercase && !/[A-Z]/.test(password)) {
    errors.push("Password must contain an uppercase letter.");
  }

  if (settings.require_lowercase && !/[a-z]/.test(password)) {
    errors.push("Password must contain a lowercase letter.");
  }

  if (settings.require_number && !/[0-9]/.test(password)) {
    errors.push("Password must contain a number.");
  }

  if (settings.require_special && !/[^A-Za-z0-9]/.test(password)) {
    errors.push("Password must contain a special character.");
  }

  return errors;
}

export async function POST(request) {
  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, message: "Invalid JSON request." },
      { status: 400 }
    );
  }

  const { setupSecret, fullName, email, password } = body || {};

  if (!validSetupSecret(setupSecret, process.env.OWNER_SETUP_SECRET)) {
    return Response.json(
      { success: false, message: "Invalid setup key." },
      { status: 403 }
    );
  }

  if (
    typeof fullName !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return Response.json(
      { success: false, message: "All fields are required." },
      { status: 400 }
    );
  }

  const cleanName = fullName.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (
    cleanName.length < 2 ||
    cleanName.length > 150 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
    cleanEmail.length > 190
  ) {
    return Response.json(
      { success: false, message: "Please enter valid account details." },
      { status: 400 }
    );
  }

  const db = getDb();
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Serialize setup requests using the Owner role row.
    const [roles] = await connection.execute(
      "SELECT id FROM roles WHERE code = 'OWNER' FOR UPDATE"
    );

    if (!roles.length) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Owner role is not configured." },
        { status: 500 }
      );
    }

    const ownerRoleId = roles[0].id;

    const [owners] = await connection.execute(
      "SELECT id FROM users WHERE role_id = ? LIMIT 1",
      [ownerRoleId]
    );

    if (owners.length) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Owner account has already been created." },
        { status: 409 }
      );
    }

    const [settingsRows] = await connection.execute(
      `SELECT password_min_length, require_uppercase,
              require_lowercase, require_number, require_special
       FROM security_settings WHERE id = 1`
    );

    const settings = settingsRows[0];

    if (!settings) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "Security settings are missing." },
        { status: 500 }
      );
    }

    const passwordErrors = validatePassword(password, settings);

    if (passwordErrors.length) {
      await connection.rollback();

      return Response.json(
        {
          success: false,
          message: "Password does not meet security requirements.",
          errors: passwordErrors,
        },
        { status: 400 }
      );
    }

    const [existingUsers] = await connection.execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [cleanEmail]
    );

    if (existingUsers.length) {
      await connection.rollback();

      return Response.json(
        { success: false, message: "This email is already registered." },
        { status: 409 }
      );
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    const [result] = await connection.execute(
      `INSERT INTO users
       (role_id, full_name, email, password_hash, status,
        is_protected, must_change_password, password_changed_at)
       VALUES (?, ?, ?, ?, 'active', 1, 0, CURRENT_TIMESTAMP)`,
      [ownerRoleId, cleanName, cleanEmail, passwordHash]
    );

    await connection.execute(
      `INSERT INTO audit_logs
       (actor_user_id, target_user_id, action, entity_type,
        entity_id, description, details)
       VALUES (?, ?, 'OWNER_CREATED', 'user', ?,
               'Initial MEGAMAX Owner account created.',
               JSON_OBJECT('email', ?))`,
      [result.insertId, result.insertId, String(result.insertId), cleanEmail]
    );

    await connection.commit();

    return Response.json(
      {
        success: true,
        message: "MEGAMAX Owner account created successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    await connection.rollback();

    console.error("Owner setup failed:", error.code || "UNKNOWN");

    return Response.json(
      { success: false, message: "Owner setup failed." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
