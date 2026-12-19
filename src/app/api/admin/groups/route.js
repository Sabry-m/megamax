
import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET() {
  await connection();

  const access = await requirePermission("groups", "view");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "You cannot view permission groups." },
      { status: access.status }
    );
  }

  try {
    const db = getDb();

    const [groups] = await db.execute(
      `SELECT
         pg.id,
         pg.name,
         pg.description,
         pg.is_active,
         pg.created_at,
         COUNT(DISTINCT gp.permission_id) AS permission_count,
         COUNT(DISTINCT ug.user_id) AS member_count
       FROM permission_groups pg
       LEFT JOIN group_permissions gp ON gp.group_id = pg.id
       LEFT JOIN user_groups ug ON ug.group_id = pg.id
       GROUP BY pg.id, pg.name, pg.description,
                pg.is_active, pg.created_at
       ORDER BY pg.created_at DESC`
    );

    return Response.json(
      { success: true, groups },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Groups GET failed:", error);

    return Response.json(
      { success: false, message: "Unable to load permission groups." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  await connection();

  const access = await requirePermission("groups", "create");

  if (!access.authorized) {
    return Response.json(
      { success: false, message: "You cannot create permission groups." },
      { status: access.status }
    );
  }

  if (access.user.role_code !== "OWNER") {
    return Response.json(
      { success: false, message: "Only the Owner can create permission groups." },
      { status: 403 }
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

  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();

  if (!name || name.length > 120) {
    return Response.json(
      {
        success: false,
        message: "Group name is required and must be under 120 characters.",
      },
      { status: 400 }
    );
  }

  if (description.length > 1000) {
    return Response.json(
      { success: false, message: "Description is too long." },
      { status: 400 }
    );
  }

  const db = getDb();
  const conn = await db.getConnection();

  try {
    const [existing] = await conn.execute(
      "SELECT id FROM permission_groups WHERE LOWER(name) = LOWER(?) LIMIT 1",
      [name]
    );

    if (existing.length) {
      return Response.json(
        { success: false, message: "A group with this name already exists." },
        { status: 409 }
      );
    }

    await conn.beginTransaction();

    const [result] = await conn.execute(
      `INSERT INTO permission_groups
         (name, description, created_by, is_active)
       VALUES (?, ?, ?, 1)`,
      [name, description || null, access.user.id]
    );

    await conn.execute(
      `INSERT INTO audit_logs
       (actor_user_id, action, entity_type, entity_id,
        description, details)
       VALUES (?, 'GROUP_CREATED', 'permission_group', ?,
               'Permission group created.', ?)`,
      [
        access.user.id,
        result.insertId,
        JSON.stringify({ name, description }),
      ]
    );

    await conn.commit();

    return Response.json(
      {
        success: true,
        message: "Permission group created.",
        groupId: String(result.insertId),
      },
      { status: 201 }
    );
  } catch (error) {
    await conn.rollback();
    console.error("Groups POST failed:", error);

    return Response.json(
      { success: false, message: "Unable to create permission group." },
      { status: 500 }
    );
  } finally {
    conn.release();
  }
}
