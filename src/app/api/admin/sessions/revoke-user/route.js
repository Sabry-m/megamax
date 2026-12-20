import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function POST(request) {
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

    const currentSessionId = access.user?.session_id;

    if (!currentSessionId) {
      return Response.json(
        {
          success: false,
          message: "Current session could not be identified.",
        },
        { status: 401 }
      );
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const userId = Number(body?.userId);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return Response.json(
        { success: false, message: "A valid user ID is required." },
        { status: 400 }
      );
    }

    const db = getDb();

    const [users] = await db.execute(
      "SELECT id, full_name FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (!users.length) {
      return Response.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    const [result] = await db.execute(
      `UPDATE sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = ?
         AND id <> ?
         AND revoked_at IS NULL`,
      [userId, currentSessionId]
    );

    return Response.json(
      {
        success: true,
        message: "Other sessions revoked successfully.",
        user: {
          id: users[0].id,
          full_name: users[0].full_name,
        },
        revokedCount: result.affectedRows,
        currentSessionPreserved: true,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("REVOKE USER SESSIONS ERROR:", error);

    return Response.json(
      {
        success: false,
        message: "Unable to revoke user sessions.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
