import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function DELETE(request, context) {
  await connection();

  try {
    const access = await requirePermission("sessions", "delete");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to revoke sessions.",
        },
        {
          status: access.status,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const { id } = await context.params;

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(id || "")) {
      return Response.json(
        { success: false, message: "Invalid session ID." },
        { status: 400 }
      );
    }

    const db = getDb();

    const [result] = await db.execute(
      `UPDATE sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND revoked_at IS NULL`,
      [id]
    );

    if (result.affectedRows === 0) {
      const [rows] = await db.execute(
        "SELECT id FROM sessions WHERE id = ? LIMIT 1",
        [id]
      );

      if (!rows.length) {
        return Response.json(
          { success: false, message: "Session not found." },
          { status: 404 }
        );
      }

      return Response.json(
        {
          success: false,
          message: "This session has already been revoked.",
        },
        { status: 409 }
      );
    }

    return Response.json(
      {
        success: true,
        message: "Session revoked successfully.",
        sessionId: id,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("REVOKE ADMIN SESSION ERROR:", error);

    return Response.json(
      { success: false, message: "Unable to revoke session." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
