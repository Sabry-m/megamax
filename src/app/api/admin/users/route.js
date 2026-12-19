
import "server-only";

import argon2 from "argon2";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

// =====================================================
// GET USERS
// =====================================================

export async function GET(request) {
  await connection();

  try {
    const access = await requirePermission("users", "view");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to view users.",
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
      "inactive",
      "suspended",
    ];

    if (!allowedStatuses.includes(requestedStatus)) {
      return Response.json(
        {
          success: false,
          message: "Invalid account status filter.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const parameters = [];

    if (requestedStatus !== "all") {
      conditions.push("u.status = ?");
      parameters.push(requestedStatus);
    }

    if (search) {
      conditions.push(
        "(u.full_name LIKE ? OR u.email LIKE ? OR u.username LIKE ?)"
      );

      const pattern = `%${search}%`;
      parameters.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const db = getDb();

    const [countRows] = await db.execute(
      `SELECT COUNT(*) AS total
       FROM users u
       ${whereClause}`,
      parameters
    );

    const total = Number(countRows[0].total);

    const [users] = await db.execute(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.username,
         u.role_id,
         r.name AS role_name,
         r.code AS role_code,
         u.status,
         u.is_protected,
         u.must_change_password,
         u.last_login_at,
         u.created_at,
         u.updated_at
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       ${whereClause}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT ? OFFSET ?`,
      [...parameters, limit, offset]
    );

    const safeUsers = users.map((user) => ({
      id: user.id.toString(),
      fullName: user.full_name,
      email: user.email,
      username: user.username,
      roleId: user.role_id.toString(),
      roleName: user.role_name,
      roleCode: user.role_code,
      status: user.status,
      isProtected: Boolean(user.is_protected),
      mustChangePassword: Boolean(user.must_change_password),
      lastLoginAt: user.last_login_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    }));

    return Response.json(
      {
        success: true,
        users: safeUsers,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
        filters: {
          search,
          status: requestedStatus,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "User listing failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to retrieve users.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

// =====================================================
// POST - CREATE USER
// =====================================================

export async function POST(request) {
  await connection();

  try {
    // 1. Check create permission.
    const access = await requirePermission("users", "create");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to create users.",
        },
        { status: access.status }
      );
    }

    // Only Owner and Administrator can create accounts.
    if (!["OWNER", "ADMIN"].includes(access.user.role_code)) {
      return Response.json(
        {
          success: false,
          message: "You are not allowed to create user accounts.",
        },
        { status: 403 }
      );
    }

    // 2. Read request body.
    let body;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        {
          success: false,
          message: "Invalid JSON request.",
        },
        { status: 400 }
      );
    }

    const fullName =
      typeof body.fullName === "string"
        ? body.fullName.trim()
        : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const username =
      typeof body.username === "string"
        ? body.username.trim()
        : "";

    const password =
      typeof body.password === "string"
        ? body.password
        : "";

    const roleId = Number(body.roleId);

    // 3. Validate user information.
    if (
      !fullName ||
      fullName.length > 150 ||
      !email ||
      email.length > 190 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return Response.json(
        {
          success: false,
          message: "Enter a valid name and email address.",
        },
        { status: 400 }
      );
    }

    if (
      username.length > 80 ||
      (username && !/^[a-zA-Z0-9_.-]+$/.test(username))
    ) {
      return Response.json(
        {
          success: false,
          message: "Username format is invalid.",
        },
        { status: 400 }
      );
    }

    if (
      !Number.isSafeInteger(roleId) ||
      roleId < 1 ||
      !password ||
      password.length > 128
    ) {
      return Response.json(
        {
          success: false,
          message: "A valid role and password are required.",
        },
        { status: 400 }
      );
    }

    // 4. Load password security policy.
    const db = getDb();

    const [settingsRows] = await db.execute(
      `SELECT
         password_min_length,
         require_uppercase,
         require_lowercase,
         require_number,
         require_special
       FROM security_settings
       WHERE id = 1`
    );

    const settings = settingsRows[0];

    if (!settings) {
      return Response.json(
        {
          success: false,
          message: "Security settings are unavailable.",
        },
        { status: 500 }
      );
    }

    const passwordValid =
      password.length >= Number(settings.password_min_length) &&
      (!settings.require_uppercase || /[A-Z]/.test(password)) &&
      (!settings.require_lowercase || /[a-z]/.test(password)) &&
      (!settings.require_number || /[0-9]/.test(password)) &&
      (!settings.require_special || /[^A-Za-z0-9]/.test(password));

    if (!passwordValid) {
      return Response.json(
        {
          success: false,
          message: "Password does not meet the current security policy.",
        },
        { status: 400 }
      );
    }

    // 5. Validate selected role.
    const [roles] = await db.execute(
      `SELECT id, name, code
       FROM roles
       WHERE id = ?
       LIMIT 1`,
      [roleId]
    );

    if (!roles.length) {
      return Response.json(
        {
          success: false,
          message: "Selected role does not exist.",
        },
        { status: 400 }
      );
    }

    const selectedRole = roles[0];

    // Never create another Owner through this endpoint.
    if (selectedRole.code === "OWNER") {
      return Response.json(
        {
          success: false,
          message: "The Owner role cannot be assigned through user creation.",
        },
        { status: 403 }
      );
    }

    // Only the Owner can create Administrators.
    if (
      selectedRole.code === "ADMIN" &&
      access.user.role_code !== "OWNER"
    ) {
      return Response.json(
        {
          success: false,
          message: "Only the Owner can create Administrators.",
        },
        { status: 403 }
      );
    }

    // 6. Hash password using Argon2id.
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    // 7. Create user and audit entry in one transaction.
    const dbConnection = await db.getConnection();

    let newUserId;

    try {
      await dbConnection.beginTransaction();

      const [result] = await dbConnection.execute(
        `INSERT INTO users
         (
           role_id,
           full_name,
           email,
           username,
           password_hash,
           status,
           is_protected,
           must_change_password
         )
         VALUES (?, ?, ?, ?, ?, 'active', 0, 1)`,
        [
          roleId,
          fullName,
          email,
          username || null,
          passwordHash,
        ]
      );

      newUserId = result.insertId;

      await dbConnection.execute(
        `INSERT INTO audit_logs
         (
           actor_user_id,
           target_user_id,
           action,
           entity_type,
           entity_id,
           description,
           details
         )
         VALUES (?, ?, 'USER_CREATED', 'user', ?,
                 'A new user account was created.', ?)`,
        [
          access.user.id,
          newUserId,
          String(newUserId),
          JSON.stringify({
            fullName,
            email,
            username: username || null,
            role: selectedRole.code,
          }),
        ]
      );

      await dbConnection.commit();
    } catch (error) {
      await dbConnection.rollback();
      throw error;
    } finally {
      dbConnection.release();
    }

    // 8. Return safe response.
    return Response.json(
      {
        success: true,
        message: "User created successfully.",
        user: {
          id: String(newUserId),
          fullName,
          email,
          username: username || null,
          roleId: String(roleId),
          roleName: selectedRole.name,
          roleCode: selectedRole.code,
          status: "active",
          mustChangePassword: true,
        },
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return Response.json(
        {
          success: false,
          message: "Email address or username is already registered.",
        },
        { status: 409 }
      );
    }

    console.error(
      "User creation failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to create user.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
