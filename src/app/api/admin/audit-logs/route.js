import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

function validDate(value) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export async function GET(request) {
  await connection();

  try {
    const access = await requirePermission("audit_logs", "view");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to view audit logs.",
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

    const action = (url.searchParams.get("action") || "")
      .trim()
      .slice(0, 100);

    const entityType = (url.searchParams.get("entity") || "")
      .trim()
      .slice(0, 100);

    const fromDate = url.searchParams.get("from") || "";
    const toDate = url.searchParams.get("to") || "";

    if (
      !validDate(fromDate) ||
      !validDate(toDate) ||
      (fromDate && toDate && fromDate > toDate)
    ) {
      return Response.json(
        {
          success: false,
          message: "Invalid date range.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const parameters = [];

    if (search) {
      const pattern = `%${search}%`;

      conditions.push(`
        (
          CAST(a.id AS CHAR) LIKE ?
          OR a.action LIKE ?
          OR a.entity_type LIKE ?
          OR a.entity_id LIKE ?
          OR a.description LIKE ?
          OR a.ip_address LIKE ?
          OR actor.full_name LIKE ?
          OR actor.email LIKE ?
          OR target.full_name LIKE ?
          OR target.email LIKE ?
        )
      `);

      parameters.push(
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern
      );
    }

    if (action) {
      conditions.push("a.action = ?");
      parameters.push(action);
    }

    if (entityType) {
      conditions.push("a.entity_type = ?");
      parameters.push(entityType);
    }

    if (fromDate) {
      conditions.push("a.created_at >= ?");
      parameters.push(`${fromDate} 00:00:00`);
    }

    if (toDate) {
      conditions.push(
        "a.created_at < DATE_ADD(?, INTERVAL 1 DAY)"
      );
      parameters.push(`${toDate} 00:00:00`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const db = getDb();

    const [countRows] = await db.execute(
      `SELECT COUNT(*) AS total
       FROM audit_logs a
       LEFT JOIN users actor ON actor.id = a.actor_user_id
       LEFT JOIN users target ON target.id = a.target_user_id
       ${whereClause}`,
      parameters
    );

    const total = Number(countRows[0]?.total || 0);

    const [rows] = await db.execute(
      `SELECT
         a.id,
         a.actor_user_id,
         actor.full_name AS actor_name,
         actor.email AS actor_email,
         a.target_user_id,
         target.full_name AS target_name,
         target.email AS target_email,
         a.action,
         a.entity_type,
         a.entity_id,
         a.description,
         a.ip_address,
         a.details,
         a.created_at
       FROM audit_logs a
       LEFT JOIN users actor ON actor.id = a.actor_user_id
       LEFT JOIN users target ON target.id = a.target_user_id
       ${whereClause}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
      [...parameters, limit, offset]
    );

    const [statsRows] = await db.execute(
      `SELECT
         COUNT(*) AS total,
         SUM(
           CASE
             WHEN created_at >= CURRENT_DATE()
             THEN 1 ELSE 0
           END
         ) AS today
       FROM audit_logs`
    );

    const [filterRows] = await db.execute(
      `SELECT DISTINCT action
       FROM audit_logs
       ORDER BY action ASC`
    );

    const [entityRows] = await db.execute(
      `SELECT DISTINCT entity_type
       FROM audit_logs
       WHERE entity_type IS NOT NULL
       ORDER BY entity_type ASC`
    );

    return Response.json(
      {
        success: true,
        logs: rows,
        stats: {
          total: Number(statsRows[0]?.total || 0),
          today: Number(statsRows[0]?.today || 0),
        },
        filters: {
          actions: filterRows.map((row) => row.action),
          entities: entityRows.map((row) => row.entity_type),
          search,
          action,
          entity: entityType,
          from: fromDate,
          to: toDate,
        },
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "GET ADMIN AUDIT LOGS ERROR:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to load audit logs.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
