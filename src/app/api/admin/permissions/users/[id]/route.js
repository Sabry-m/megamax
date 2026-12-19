import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET(request, { params }) {
  await connection();

  const access = await requirePermission("permissions", "view");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "You cannot view user permissions." },
      { status: access.status }
    );
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json(
      { success: false, message: "Invalid user ID." },
      { status: 400 }
    );
  }

  try {
    const db = getDb();

    const [users] = await db.execute(
      `SELECT u.id, u.full_name, u.email, u.is_protected,
              r.code AS role_code
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`,
      [id]
    );

    if (!users.length) {
      return Response.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    const [permissions] = await db.execute(
      `SELECT pm.id AS permission_id,
              pg.page_key, pg.name AS page_name,
              pm.action, up.effect
       FROM permissions pm
       INNER JOIN pages pg ON pg.id = pm.page_id
       LEFT JOIN user_permissions up
         ON up.permission_id = pm.id AND up.user_id = ?
       WHERE pg.is_active = 1
       ORDER BY pg.sort_order, pg.name, pm.action`,
      [id]
    );

    return Response.json({
      success: true,
      user: {
        id: String(users[0].id),
        fullName: users[0].full_name,
        email: users[0].email,
        isProtected: Boolean(users[0].is_protected),
        roleCode: users[0].role_code
      },
      permissions
    });
  } catch (error) {
    console.error("User permissions GET failed:", error);

    return Response.json(
      { success: false, message: "Unable to load user permissions." },
      { status: 500 }
    );
  }
}

export async function PUT(request, { params }) {
  await connection();

  const access = await requirePermission("permissions", "edit");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "You cannot edit user permissions." },
      { status: access.status }
    );
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json(
      { success: false, message: "Only the Owner can edit individual permissions." },
      { status: 403 }
    );
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json(
      { success: false, message: "Invalid user ID." },
      { status: 400 }
    );
  }

  if (String(access.user.id) === String(id)) {
    return Response.json(
      { success: false, message: "You cannot change your own permissions." },
      { status: 403 }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, message: "Invalid JSON request." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.permissions) || body.permissions.length > 500) {
    return Response.json(
      { success: false, message: "Invalid permissions list." },
      { status: 400 }
    );
  }

  const entries = [];
  const seen = new Set();

  for (const item of body.permissions) {
    const permissionId = Number(item?.permissionId);
    const effect = item?.effect;

    if (
      !Number.isSafeInteger(permissionId) ||
      permissionId < 1 ||
      !["allow", "deny", "inherit"].includes(effect) ||
      seen.has(permissionId)
    ) {
      return Response.json(
        { success: false, message: "Invalid permission entry." },
        { status: 400 }
      );
    }

    seen.add(permissionId);
    entries.push({ permissionId, effect });
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    const [users] = await conn.execute(
      `SELECT u.id, u.is_protected, r.code AS role_code
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? FOR UPDATE`,
      [id]
    );

    if (!users.length) {
      await conn.rollback();
      return Response.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    if (Boolean(users[0].is_protected) || users[0].role_code === "OWNER") {
      await conn.rollback();
      return Response.json(
        { success: false, message: "Protected Owner account cannot be changed." },
        { status: 403 }
      );
    }

    const ids = entries.map(entry => entry.permissionId);

    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");

      const [validRows] = await conn.execute(
        `SELECT id FROM permissions WHERE id IN (${placeholders})`,
        ids
      );

      if (validRows.length !== ids.length) {
        await conn.rollback();
        return Response.json(
          { success: false, message: "Invalid permission IDs." },
          { status: 400 }
        );
      }
    }

    for (const entry of entries) {
      if (entry.effect === "inherit") {
        await conn.execute(
          `DELETE FROM user_permissions
           WHERE user_id = ? AND permission_id = ?`,
          [id, entry.permissionId]
        );
      } else {
        await conn.execute(
          `INSERT INTO user_permissions
             (user_id, permission_id, effect, granted_by)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             effect = VALUES(effect),
             granted_by = VALUES(granted_by),
             updated_at = CURRENT_TIMESTAMP`,
          [id, entry.permissionId, entry.effect, access.user.id]
        );
      }
    }

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, target_user_id, action, entity_type,
        entity_id, description, details)
       VALUES (?, ?, 'USER_PERMISSIONS_UPDATED', 'user', ?,
       'Individual user permissions were updated.', ?)`,
      [
        access.user.id,
        id,
        id,
        JSON.stringify({ permissions: entries })
      ]
    );

    await conn.commit();

    return Response.json({
      success: true,
      message: "User permissions saved successfully."
    });
  } catch (error) {
    await conn.rollback();
    console.error("User permissions PUT failed:", error);

    return Response.json(
      { success: false, message: "Unable to save user permissions." },
      { status: 500 }
    );
  } finally {
    conn.release();
  }
}