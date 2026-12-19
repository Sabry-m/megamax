import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET() {
  await connection();

  try {
    const access = await requirePermission("roles", "view");

    if (!access.authorized) {
      return Response.json(
        { success: false, message: "You cannot view roles." },
        { status: access.status }
      );
    }

    const db = getDb();

    const [roles] = await db.execute(
      `SELECT id, name, code, description, is_system, is_owner_role
       FROM roles
       ORDER BY id`
    );

    const [permissions] = await db.execute(
      `SELECT pm.id, pg.page_key, pg.name AS page_name,
              pm.action
       FROM permissions pm
       INNER JOIN pages pg ON pg.id = pm.page_id
       WHERE pg.is_active = 1
       ORDER BY pg.sort_order, pg.name, pm.action`
    );

    const [assignments] = await db.execute(
      `SELECT role_id, permission_id
       FROM role_permissions`
    );

    const result = roles.map((role) => ({
      id: String(role.id),
      name: role.name,
      code: role.code,
      description: role.description,
      isSystem: Boolean(role.is_system),
      isOwnerRole: Boolean(role.is_owner_role),
      permissionIds: assignments
        .filter((item) => String(item.role_id) === String(role.id))
        .map((item) => Number(item.permission_id)),
    }));

    return Response.json(
      { success: true, roles: result, permissions },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Roles GET failed:", error.message);
    return Response.json(
      { success: false, message: "Unable to load roles." },
      { status: 500 }
    );
  }
}
