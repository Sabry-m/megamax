
import "server-only";

import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  hashSessionToken,
  clearSessionCookie,
} from "@/lib/auth/session";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("megamax_session")?.value;

    if (token) {
      const db = getDb();
      const tokenHash = hashSessionToken(token);

      const [sessions] = await db.execute(
        `SELECT id, user_id
         FROM sessions
         WHERE token_hash = ?
           AND revoked_at IS NULL
         LIMIT 1`,
        [tokenHash]
      );

      if (sessions.length > 0) {
        const session = sessions[0];

        await db.execute(
          `UPDATE sessions
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE id = ?
             AND revoked_at IS NULL`,
          [session.id]
        );

        await db.execute(
          `INSERT INTO audit_logs
           (actor_user_id, target_user_id, action,
            entity_type, entity_id, description)
           VALUES (?, ?, 'LOGOUT', 'user', ?,
                   'User signed out successfully.')`,
          [
            session.user_id,
            session.user_id,
            String(session.user_id),
          ]
        );
      }
    }

    await clearSessionCookie();

    return Response.json({
      success: true,
      message: "Logout successful.",
    });
  } catch (error) {
    console.error(
      "Logout failed:",
      error.code || "UNKNOWN"
    );

    // Clear the browser cookie even if the database operation fails.
    try {
      await clearSessionCookie();
    } catch {
      // Cookie clearing may also fail.
    }

    return Response.json(
      {
        success: false,
        message: "Unable to complete logout.",
      },
      { status: 500 }
    );
  }
}
