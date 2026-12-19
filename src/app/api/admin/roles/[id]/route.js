import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function PUT(request, { params }) {
  await connection();

  const access = await requirePermission("roles", "edit");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "You cannot edit roles." },
      { status: access.status }
    );
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json(
      { success: false, message: "Only the Owner can change role permissions." },
      { status: 403 }
    );
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json(
      { success: false, message: "Invalid role ID." },
      { status: 400 }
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

  if (!Array.isArray(body.permissionIds) || body.permissionIds.length > 500) {
    return Response.json(
      { success: false, message: "Invalid permission list." },
      { status: 400 }
    );
  }

  const permissionIds = [...new Set(body.permissionIds.map(Number))];

  if (permissionIds.some(
    value => !Number.isSafeInteger(value) || value < 1
  )) {
    return Response.json(
      { success: false, message: "Invalid permission IDs." },
      { status: 400 }
    );
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    const [roleRows] = await conn.execute(
      `SELECT id, code, is_owner_role
       FROM roles WHERE id = ? FOR UPDATE`,
      [id]
    );

    if (!roleRows.length) {
      await conn.rollback();
      return Response.json(
        { success: false, message: "Role not found." },
        { status: 404 }
      );
    }

    const role = roleRows[0];

    if (role.code === "OWNER" || Boolean(role.is_owner_role)) {
      await conn.rollback();
      return Response.json(
        { success: false, message: "Owner permissions cannot be modified." },
        { status: 403 }
      );
    }

    if (permissionIds.length) {
      const placeholders = permissionIds.map(() => "?").join(",");

      const [validRows] = await conn.execute(
        `SELECT id FROM permissions WHERE id IN (${placeholders})`,
        permissionIds
      );

      if (validRows.length !== permissionIds.length) {
        await conn.rollback();
        return Response.json(
          { success: false, message: "Invalid permission IDs." },
          { status: 400 }
        );
      }
    }

    await conn.execute(
      "DELETE FROM role_permissions WHERE role_id = ?",
      [id]
    );

    for (const permissionId of permissionIds) {
      await conn.execute(
        `INSERT INTO role_permissions (role_id, permission_id)
         VALUES (?, ?)`,
        [id, permissionId]
      );
    }

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id,
        description, details)
       VALUES (?, 'ROLE_PERMISSIONS_UPDATED', 'role', ?,
       'Role permissions were updated.', ?)`,
      [
        access.user.id,
        id,
        JSON.stringify({ permissionIds })
      ]
    );

    await conn.commit();

    return Response.json({
      success: true,
      message: "Role permissions saved successfully.",
      permissionIds
    });
  } catch (error) {
    await conn.rollback();
    console.error("Role permission update failed:", error);

    return Response.json(
      { success: false, message: "Unable to save role permissions." },
      { status: 500 }
    );
  } finally {
    conn.release();
  }
}