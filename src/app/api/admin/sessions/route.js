import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

export async function GET(request) {
  await connection();

  try {
    const access = await requirePermission("sessions", "view");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to view sessions.",
        },
        {
          status: access.status,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const url = new URL(request.url);

    const pageValue = Number(url.searchParams.get("page") || 1);
    const limitValue = Number(url.searchParams.get("limit") || 10);

    const page = Number.isInteger(pageValue)
      ? Math.max(1, pageValue)
      : 1;

    const limit = Number.isInteger(limitValue)
      ? Math.min(100, Math.max(1, limitValue))
      : 10;

    const offset = (page - 1) * limit;

    const search = (url.searchParams.get("q") || "")
      .trim()
      .slice(0, 100);

    const requestedStatus = (
      url.searchParams.get("status") || "all"
    ).toLowerCase();

    const allowedStatuses = [
      "all",
      "active",
      "expired",
      "revoked",
    ];

    if (!allowedStatuses.includes(requestedStatus)) {
      return Response.json(
        {
          success: false,
          message: "Invalid session status filter.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const parameters = [];

    if (requestedStatus === "active") {
      conditions.push(`
        s.revoked_at IS NULL
        AND s.idle_expires_at > CURRENT_TIMESTAMP
        AND s.absolute_expires_at > CURRENT_TIMESTAMP
      `);
    } else if (requestedStatus === "expired") {
      conditions.push(`
        s.revoked_at IS NULL
        AND (
          s.idle_expires_at <= CURRENT_TIMESTAMP
          OR s.absolute_expires_at <= CURRENT_TIMESTAMP
        )
      `);
    } else if (requestedStatus === "revoked") {
      conditions.push("s.revoked_at IS NOT NULL");
    }

    if (search) {
      conditions.push(`
        (
          u.full_name LIKE ?
          OR u.email LIKE ?
          OR s.ip_address LIKE ?
        )
      `);

      const pattern = `%${search}%`;
      parameters.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const db = getDb();

    const [countRows] = await db.execute(
      `SELECT COUNT(*) AS total
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       ${whereClause}`,
      parameters
    );

    const [rows] = await db.execute(
      `SELECT
         s.id,
         s.user_id,
         u.full_name,
         u.email,
         s.ip_address,
         s.user_agent,
         s.last_seen_at,
         s.idle_expires_at,
         s.absolute_expires_at,
         s.revoked_at,
         s.created_at,
         CASE
           WHEN s.revoked_at IS NOT NULL THEN 'revoked'
           WHEN s.idle_expires_at <= CURRENT_TIMESTAMP
             OR s.absolute_expires_at <= CURRENT_TIMESTAMP
             THEN 'expired'
           ELSE 'active'
         END AS session_status
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT ? OFFSET ?`,
      [...parameters, limit, offset]
    );

    return Response.json(
      {
        success: true,
        sessions: rows,
        pagination: {
          page,
          limit,
          total: Number(countRows[0]?.total || 0),
          totalPages: Math.ceil(
            Number(countRows[0]?.total || 0) / limit
          ),
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("GET ADMIN SESSIONS ERROR:", error);

    return Response.json(
      {
        success: false,
        message: "Unable to load sessions.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
