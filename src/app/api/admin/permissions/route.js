import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET() {
  await connection();

  try {
    const access = await requirePermission("permissions", "view");

    if (!access.authorized) {
      return Response.json(
        { success: false, message: "You cannot view permissions." },
        { status: access.status }
      );
    }

    const db = getDb();

    const [rows] = await db.execute(
      `SELECT
         pm.id,
         pg.page_key,
         pg.name AS page_name,
         pg.route_path,
         pm.action
       FROM permissions pm
       INNER JOIN pages pg ON pg.id = pm.page_id
       WHERE pg.is_active = 1
       ORDER BY pg.sort_order, pg.name, pm.action`
    );

    return Response.json(
      { success: true, permissions: rows },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Permissions GET failed:", error.message);

    return Response.json(
      { success: false, message: "Unable to load permissions." },
      { status: 500 }
    );
  }
}
