import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

const SETTINGS_QUERY = `
  SELECT
    idle_timeout_minutes,
    absolute_timeout_hours,
    max_active_sessions,
    lockout_threshold,
    lockout_minutes,
    password_min_length,
    require_uppercase,
    require_lowercase,
    require_number,
    require_special
  FROM security_settings
  WHERE id = 1
`;

function normalizeSettings(row) {
  return {
    idle_timeout_minutes: Number(row.idle_timeout_minutes),
    absolute_timeout_hours: Number(row.absolute_timeout_hours),
    max_active_sessions: Number(row.max_active_sessions),
    lockout_threshold: Number(row.lockout_threshold),
    lockout_minutes: Number(row.lockout_minutes),
    password_min_length: Number(row.password_min_length),
    require_uppercase: Boolean(row.require_uppercase),
    require_lowercase: Boolean(row.require_lowercase),
    require_number: Boolean(row.require_number),
    require_special: Boolean(row.require_special),
  };
}

function validateSettings(body) {
  const numericRules = {
    idle_timeout_minutes: [1, 1440],
    absolute_timeout_hours: [1, 168],
    max_active_sessions: [1, 20],
    lockout_threshold: [1, 20],
    lockout_minutes: [1, 1440],
    password_min_length: [8, 128],
  };

  const booleanFields = [
    "require_uppercase",
    "require_lowercase",
    "require_number",
    "require_special",
  ];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Invalid settings data.";
  }

  for (const [field, [minimum, maximum]] of Object.entries(numericRules)) {
    const value = body[field];

    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < minimum ||
      value > maximum
    ) {
      return `${field} must be a whole number between ${minimum} and ${maximum}.`;
    }
  }

  for (const field of booleanFields) {
    if (typeof body[field] !== "boolean") {
      return `${field} must be true or false.`;
    }
  }

  return null;
}

export async function GET() {
  await connection();

  try {
    const access = await requirePermission("security", "view");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message: access.status === 401
            ? "Authentication required."
            : "You do not have permission to view security settings.",
        },
        {
          status: access.status,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const db = getDb();
    const [rows] = await db.execute(SETTINGS_QUERY);

    if (!rows.length) {
      return Response.json(
        { success: false, message: "Security settings not found." },
        { status: 404 }
      );
    }

    return Response.json(
      {
        success: true,
        settings: normalizeSettings(rows[0]),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("GET SECURITY SETTINGS ERROR:", error);

    return Response.json(
      { success: false, message: "Unable to load security settings." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  await connection();

  try {
    const access = await requirePermission("security", "edit");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message: access.status === 401
            ? "Authentication required."
            : "You do not have permission to update security settings.",
        },
        { status: access.status }
      );
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, message: "Invalid request data." },
        { status: 400 }
      );
    }

    const validationError = validateSettings(body);

    if (validationError) {
      return Response.json(
        { success: false, message: validationError },
        { status: 400 }
      );
    }

    const db = getDb();
    const dbConnection = await db.getConnection();

    try {
      await dbConnection.beginTransaction();

      const [oldRows] = await dbConnection.execute(
        `${SETTINGS_QUERY} FOR UPDATE`
      );

      if (!oldRows.length) {
        await dbConnection.rollback();

        return Response.json(
          { success: false, message: "Security settings not found." },
          { status: 404 }
        );
      }

      const previousSettings = normalizeSettings(oldRows[0]);

      await dbConnection.execute(
        `UPDATE security_settings
         SET idle_timeout_minutes = ?,
             absolute_timeout_hours = ?,
             max_active_sessions = ?,
             lockout_threshold = ?,
             lockout_minutes = ?,
             password_min_length = ?,
             require_uppercase = ?,
             require_lowercase = ?,
             require_number = ?,
             require_special = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = 1`,
        [
          body.idle_timeout_minutes,
          body.absolute_timeout_hours,
          body.max_active_sessions,
          body.lockout_threshold,
          body.lockout_minutes,
          body.password_min_length,
          body.require_uppercase,
          body.require_lowercase,
          body.require_number,
          body.require_special,
        ]
      );

      const newSettings = {
        idle_timeout_minutes: body.idle_timeout_minutes,
        absolute_timeout_hours: body.absolute_timeout_hours,
        max_active_sessions: body.max_active_sessions,
        lockout_threshold: body.lockout_threshold,
        lockout_minutes: body.lockout_minutes,
        password_min_length: body.password_min_length,
        require_uppercase: body.require_uppercase,
        require_lowercase: body.require_lowercase,
        require_number: body.require_number,
        require_special: body.require_special,
      };

      await dbConnection.execute(
        `INSERT INTO audit_logs
         (actor_user_id, action, entity_type, entity_id,
          description, details)
         VALUES (?, 'UPDATE', 'security_settings', '1',
                 'Security settings were updated.', ?)`,
        [
          access.user.id,
          JSON.stringify({
            previous: previousSettings,
            updated: newSettings,
          }),
        ]
      );

      await dbConnection.commit();

      return Response.json(
        {
          success: true,
          message: "Security settings updated successfully.",
          settings: newSettings,
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        }
      );
    } catch (error) {
      await dbConnection.rollback();
      throw error;
    } finally {
      dbConnection.release();
    }
  } catch (error) {
    console.error("UPDATE SECURITY SETTINGS ERROR:", error);

    return Response.json(
      { success: false, message: "Unable to update security settings." },
      { status: 500 }
    );
  }
}
