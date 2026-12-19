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
    return Response.json({ success: false, message: "Only the Owner can manage group members." }, { status: 403 });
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

  if (!Array.isArray(body.userIds) || body.userIds.length > 1000) {
    return Response.json({ success: false, message: "Invalid user list." }, { status: 400 });
  }

  const userIds = [...new Set(body.userIds.map(String))];

  if (userIds.some(value => !/^[1-9]\d*$/.test(value))) {
    return Response.json({ success: false, message: "Invalid user IDs." }, { status: 400 });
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
      return Response.json({ success: false, message: "Reactivate this group before assigning members." }, { status: 409 });
    }

    if (userIds.length) {
      const placeholders = userIds.map(() => "?").join(",");

      const [validUsers] = await conn.execute(
        `SELECT id FROM users
         WHERE status = 'active' AND id IN (${placeholders})`,
        userIds
      );

      if (validUsers.length !== userIds.length) {
        await conn.rollback();
        return Response.json({ success: false, message: "One or more users do not exist or are inactive." }, { status: 400 });
      }
    }

    await conn.execute(
      "DELETE FROM user_groups WHERE group_id = ?",
      [id]
    );

    for (const userId of userIds) {
      await conn.execute(
        `INSERT INTO user_groups (user_id, group_id, assigned_by)
         VALUES (?, ?, ?)`,
        [userId, id, access.user.id]
      );
    }

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id,
        description, details)
       VALUES (?, 'GROUP_MEMBERS_UPDATED', 'permission_group', ?,
               'Group membership updated.', ?)`,
      [access.user.id, id, JSON.stringify({ userIds })]
    );

    await conn.commit();

    return Response.json({
      success: true,
      message: "Group members saved.",
      userIds
    });
  } catch (error) {
    await conn.rollback();
    console.error("Group members PUT failed:", error);

    return Response.json({ success: false, message: "Unable to save group members." }, { status: 500 });
  } finally {
    conn.release();
  }
}