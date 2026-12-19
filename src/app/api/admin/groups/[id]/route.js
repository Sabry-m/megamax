import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET(request, { params }) {
  await connection();

  const access = await requirePermission("groups", "view");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "Access denied." },
      { status: access.status }
    );
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json({ success: false, message: "Invalid group ID." }, { status: 400 });
  }

  try {
    const db = getDb();

    const [groups] = await db.execute(
      `SELECT id, name, description, is_active, created_at
       FROM permission_groups WHERE id = ? LIMIT 1`,
      [id]
    );

    if (!groups.length) {
      return Response.json({ success: false, message: "Group not found." }, { status: 404 });
    }

    const [permissions] = await db.execute(
      `SELECT permission_id FROM group_permissions WHERE group_id = ?`,
      [id]
    );

    const [members] = await db.execute(
      `SELECT user_id FROM user_groups WHERE group_id = ?`,
      [id]
    );

    return Response.json({
      success: true,
      group: groups[0],
      permissionIds: permissions.map(row => Number(row.permission_id)),
      userIds: members.map(row => String(row.user_id))
    });
  } catch (error) {
    console.error("Group GET failed:", error);

    return Response.json(
      { success: false, message: "Unable to load group." },
      { status: 500 }
    );
  }
}

export async function PUT(request, { params }) {
  await connection();

  const access = await requirePermission("groups", "edit");

  if (!access.authorized) {
    return Response.json({ success: false, message: "Access denied." }, { status: access.status });
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json({ success: false, message: "Only the Owner can edit groups." }, { status: 403 });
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

  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();

  if (!name || name.length > 120 || description.length > 1000) {
    return Response.json({ success: false, message: "Check the group name and description." }, { status: 400 });
  }

  if (typeof body.isActive !== "undefined" && typeof body.isActive !== "boolean") {
    return Response.json({ success: false, message: "Invalid active status." }, { status: 400 });
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    const [groups] = await conn.execute(
      "SELECT id FROM permission_groups WHERE id = ? FOR UPDATE",
      [id]
    );

    if (!groups.length) {
      await conn.rollback();
      return Response.json({ success: false, message: "Group not found." }, { status: 404 });
    }

    const [duplicates] = await conn.execute(
      `SELECT id FROM permission_groups
       WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1`,
      [name, id]
    );

    if (duplicates.length) {
      await conn.rollback();
      return Response.json({ success: false, message: "Another group already uses this name." }, { status: 409 });
    }

    await conn.execute(
      `UPDATE permission_groups
       SET name = ?, description = ?, is_active = ?
       WHERE id = ?`,
      [name, description || null, body.isActive === false ? 0 : 1, id]
    );

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id,
        description, details)
       VALUES (?, 'GROUP_UPDATED', 'permission_group', ?,
               'Permission group updated.', ?)`,
      [access.user.id, id, JSON.stringify({ name, description, isActive: body.isActive !== false })]
    );

    await conn.commit();

    return Response.json({ success: true, message: "Group updated successfully." });
  } catch (error) {
    await conn.rollback();
    console.error("Group PUT failed:", error);

    return Response.json({ success: false, message: "Unable to update group." }, { status: 500 });
  } finally {
    conn.release();
  }
}

export async function DELETE(request, { params }) {
  await connection();

  const access = await requirePermission("groups", "delete");

  if (!access.authorized) {
    return Response.json({ success: false, message: "Access denied." }, { status: access.status });
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json({ success: false, message: "Only the Owner can deactivate groups." }, { status: 403 });
  }

  const { id } = await params;

  if (!/^[1-9]\d*$/.test(String(id))) {
    return Response.json({ success: false, message: "Invalid group ID." }, { status: 400 });
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    const [result] = await conn.execute(
      `UPDATE permission_groups SET is_active = 0 WHERE id = ?`,
      [id]
    );

    if (!result.affectedRows) {
      await conn.rollback();
      return Response.json({ success: false, message: "Group not found." }, { status: 404 });
    }

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id, description)
       VALUES (?, 'GROUP_DEACTIVATED', 'permission_group', ?,
               'Permission group deactivated.')`,
      [access.user.id, id]
    );

    await conn.commit();

    return Response.json({ success: true, message: "Group deactivated. Its members no longer receive its permissions." });
  } catch (error) {
    await conn.rollback();
    console.error("Group DELETE failed:", error);

    return Response.json({ success: false, message: "Unable to deactivate group." }, { status: 500 });
  } finally {
    conn.release();
  }
}