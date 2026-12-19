import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function PUT(request, { params }) {
  await connection();

  const access = await requirePermission("groups", "edit");

  if (!access.authorized) {
    return Response.json({ success: false, message: "Access denied." }, { status: access.status });
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json({ success: false, message: "Only the Owner can assign group permissions." }, { status: 403 });
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json({ success: false, message: "Invalid group ID." }, { status: 400 });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, message: "Invalid request." }, { status: 400 });
  }

  if (!Array.isArray(body.permissionIds) || body.permissionIds.length > 500) {
    return Response.json({ success: false, message: "Invalid permission list." }, { status: 400 });
  }

  const permissionIds = [...new Set(body.permissionIds.map(Number))];

  if (permissionIds.some(value => !Number.isSafeInteger(value) || value < 1)) {
    return Response.json({ success: false, message: "Invalid permission IDs." }, { status: 400 });
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    const [groups] = await conn.execute(
      `SELECT id, is_active FROM permission_groups WHERE id = ? FOR UPDATE`,
      [id]
    );

    if (!groups.length) {
      await conn.rollback();
      return Response.json({ success: false, message: "Group not found." }, { status: 404 });
    }

    if (!Boolean(groups[0].is_active)) {
      await conn.rollback();
      return Response.json({ success: false, message: "Reactivate this group before changing permissions." }, { status: 409 });
    }

    if (permissionIds.length) {
      const placeholders = permissionIds.map(() => "?").join(",");

      const [valid] = await conn.execute(
        `SELECT id FROM permissions WHERE id IN (${placeholders})`,
        permissionIds
      );

      if (valid.length !== permissionIds.length) {
        await conn.rollback();
        return Response.json({ success: false, message: "One or more permissions do not exist." }, { status: 400 });
      }
    }

    await conn.execute(
      "DELETE FROM group_permissions WHERE group_id = ?",
      [id]
    );

    for (const permissionId of permissionIds) {
      await conn.execute(
        `INSERT INTO group_permissions (group_id, permission_id)
         VALUES (?, ?)`,
        [id, permissionId]
      );
    }

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id,
        description, details)
       VALUES (?, 'GROUP_PERMISSIONS_UPDATED', 'permission_group', ?,
               'Group permissions updated.', ?)`,
      [access.user.id, id, JSON.stringify({ permissionIds })]
    );

    await conn.commit();

    return Response.json({
      success: true,
      message: "Group permissions saved.",
      permissionIds
    });
  } catch (error) {
    await conn.rollback();
    console.error("Group permissions PUT failed:", error);

    return Response.json({ success: false, message: "Unable to save group permissions." }, { status: 500 });
  } finally {
    conn.release();
  }
}