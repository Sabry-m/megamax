
import "server-only";

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";

// =====================================================
// HELPERS
// =====================================================

async function getTargetUser(db, userId) {
  const [rows] = await db.execute(
    `SELECT
       u.id,
       u.full_name,
       u.email,
       u.username,
       u.role_id,
       u.status,
       u.is_protected,
       r.name AS role_name,
       r.code AS role_code
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );

  return rows[0] || null;
}

function validUserId(id) {
  return typeof id === "string" && /^[1-9][0-9]*$/.test(id);
}

function canManageTarget(actor, target) {
  if (actor.role_code !== "OWNER") return false;
  if (target.is_protected) return false;
  if (target.role_code === "OWNER") return false;

  return true;
}

// =====================================================
// PUT - UPDATE USER DETAILS AND ROLE
// =====================================================

export async function PUT(request, { params }) {
  await connection();

  try {
    const access = await requirePermission("users", "edit");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to edit users.",
        },
        { status: access.status }
      );
    }

    if (access.user.role_code !== "OWNER") {
      return Response.json(
        {
          success: false,
          message: "You are not allowed to edit user accounts.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    if (!validUserId(id)) {
      return Response.json(
        { success: false, message: "Invalid user ID." },
        { status: 400 }
      );
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, message: "Invalid JSON request." },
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

    const roleId = Number(body.roleId);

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
        { success: false, message: "Username format is invalid." },
        { status: 400 }
      );
    }

    if (!Number.isSafeInteger(roleId) || roleId < 1) {
      return Response.json(
        { success: false, message: "Select a valid role." },
        { status: 400 }
      );
    }

    const db = getDb();
    const dbConnection = await db.getConnection();

    try {
      await dbConnection.beginTransaction();

      const [targetRows] = await dbConnection.execute(
        `SELECT
           u.id,
           u.full_name,
           u.email,
           u.username,
           u.role_id,
           u.status,
           u.is_protected,
           r.code AS role_code
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?
         FOR UPDATE`,
        [id]
      );

      const target = targetRows[0];

      if (!target) {
        await dbConnection.rollback();

        return Response.json(
          { success: false, message: "User not found." },
          { status: 404 }
        );
      }

      if (!canManageTarget(access.user, target)) {
        await dbConnection.rollback();

        return Response.json(
          {
            success: false,
            message: "You are not allowed to modify this account.",
          },
          { status: 403 }
        );
      }

      if (
        String(access.user.id) === String(id) &&
        String(target.role_id) !== String(roleId)
      ) {
        await dbConnection.rollback();

        return Response.json(
          {
            success: false,
            message: "You cannot change your own role.",
          },
          { status: 403 }
        );
      }

      const [roleRows] = await dbConnection.execute(
        `SELECT id, name, code
         FROM roles
         WHERE id = ?
         LIMIT 1`,
        [roleId]
      );

      if (!roleRows.length || roleRows[0].code === "OWNER") {
        await dbConnection.rollback();

        return Response.json(
          {
            success: false,
            message: "This role cannot be assigned.",
          },
          { status: 400 }
        );
      }

      const selectedRole = roleRows[0];

      if (
        selectedRole.code === "ADMIN" &&
        access.user.role_code !== "OWNER"
      ) {
        await dbConnection.rollback();

        return Response.json(
          {
            success: false,
            message: "Only the Owner can assign the Administrator role.",
          },
          { status: 403 }
        );
      }

      const [updateResult] = await dbConnection.execute(
        `UPDATE users
         SET
           full_name = ?,
           email = ?,
           username = ?,
           role_id = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          fullName,
          email,
          username || null,
          roleId,
          id,
        ]
      );

      if (updateResult.affectedRows !== 1) {
        throw new Error("USER_UPDATE_FAILED");
      }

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
         VALUES (?, ?, 'USER_UPDATED', 'user', ?,
                 'User account details were updated.', ?)`,
        [
          access.user.id,
          id,
          id,
          JSON.stringify({
            fullName,
            email,
            username: username || null,
            previousRoleId: String(target.role_id),
            newRoleId: String(roleId),
            newRoleCode: selectedRole.code,
          }),
        ]
      );

      await dbConnection.commit();

      return Response.json(
        {
          success: true,
          message: "User updated successfully.",
          user: {
            id,
            fullName,
            email,
            username: username || null,
            roleId: String(roleId),
            roleName: selectedRole.name,
            roleCode: selectedRole.code,
          },
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        }
      );
    } catch (error) {
      await dbConnection.rollback();
      throw error;
    } finally {
      dbConnection.release();
    }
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
      "User update failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      { success: false, message: "Unable to update user." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

// =====================================================
// PATCH - CHANGE ACCOUNT STATUS
// =====================================================

export async function PATCH(request, { params }) {
  await connection();

  try {
    const access = await requirePermission("users", "edit");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message:
            access.status === 401
              ? "Authentication required."
              : "You do not have permission to change account status.",
        },
        { status: access.status }
      );
    }

    if (access.user.role_code !== "OWNER") {
      return Response.json(
        {
          success: false,
          message: "You are not allowed to manage account status.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    if (!validUserId(id)) {
      return Response.json(
        { success: false, message: "Invalid user ID." },
        { status: 400 }
      );
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, message: "Invalid JSON request." },
        { status: 400 }
      );
    }

    const status = body.status;

    if (!["active", "inactive", "suspended"].includes(status)) {
      return Response.json(
        {
          success: false,
          message: "Status must be active, inactive or suspended.",
        },
        { status: 400 }
      );
    }

    if (String(access.user.id) === String(id)) {
      return Response.json(
        {
          success: false,
          message: "You cannot change your own account status.",
        },
        { status: 403 }
      );
    }

    const db = getDb();
    const dbConnection = await db.getConnection();

    try {
      await dbConnection.beginTransaction();

      const [targetRows] = await dbConnection.execute(
        `SELECT
           u.id,
           u.status,
           u.is_protected,
           r.code AS role_code
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?
         FOR UPDATE`,
        [id]
      );

      const target = targetRows[0];

      if (!target) {
        await dbConnection.rollback();

        return Response.json(
          { success: false, message: "User not found." },
          { status: 404 }
        );
      }

      if (!canManageTarget(access.user, target)) {
        await dbConnection.rollback();

        return Response.json(
          {
            success: false,
            message: "You are not allowed to manage this account.",
          },
          { status: 403 }
        );
      }

      await dbConnection.execute(
        `UPDATE users
         SET status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [status, id]
      );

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
         VALUES (?, ?, 'USER_STATUS_CHANGED', 'user', ?,
                 'User account status was changed.', ?)`,
        [
          access.user.id,
          id,
          id,
          JSON.stringify({
            previousStatus: target.status,
            newStatus: status,
          }),
        ]
      );

      await dbConnection.commit();

      return Response.json(
        {
          success: true,
          message: `User account ${status} successfully.`,
          user: {
            id,
            status,
          },
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        }
      );
    } catch (error) {
      await dbConnection.rollback();
      throw error;
    } finally {
      dbConnection.release();
    }
  } catch (error) {
    console.error(
      "User status update failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to change user account status.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

// =====================================================
// DELETE - PERMANENTLY DELETE USER ACCOUNT
// OWNER ONLY
// =====================================================

export async function DELETE(request, { params }) {
  await connection();

  let dbConnection;

  try {
    const access = await requirePermission("users", "delete");

    if (!access.authorized) {
      return Response.json(
        {
          success: false,
          message: access.status === 401
            ? "Authentication required."
            : "You do not have permission to delete users.",
        },
        { status: access.status }
      );
    }

    if (access.user.role_code !== "OWNER") {
      return Response.json(
        {
          success: false,
          message: "Only the Owner can permanently delete user accounts.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;

    if (!validUserId(id)) {
      return Response.json(
        { success: false, message: "Invalid user ID." },
        { status: 400 }
      );
    }

    if (String(access.user.id) === String(id)) {
      return Response.json(
        {
          success: false,
          message: "You cannot delete your own account.",
        },
        { status: 403 }
      );
    }

    const db = getDb();
    dbConnection = await db.getConnection();

    await dbConnection.beginTransaction();

    const [targetRows] = await dbConnection.execute(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.username,
         u.is_protected,
         r.code AS role_code,
         r.name AS role_name
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?
       FOR UPDATE`,
      [id]
    );

    const target = targetRows[0];

    if (!target) {
      await dbConnection.rollback();

      return Response.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    if (!canManageTarget(access.user, target)) {
      await dbConnection.rollback();

      return Response.json(
        {
          success: false,
          message: "The protected Owner account cannot be deleted.",
        },
        { status: 403 }
      );
    }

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
       VALUES (?, ?, 'USER_DELETED', 'user', ?,
               'User account was permanently deleted.', ?)`,
      [
        access.user.id,
        id,
        id,
        JSON.stringify({
          deletedUserId: String(target.id),
          fullName: target.full_name,
          email: target.email,
          username: target.username,
          roleCode: target.role_code,
          roleName: target.role_name,
        }),
      ]
    );

    const [deleteResult] = await dbConnection.execute(
      "DELETE FROM users WHERE id = ?",
      [id]
    );

    if (deleteResult.affectedRows !== 1) {
      throw new Error("USER_DELETE_FAILED");
    }

    await dbConnection.commit();

    return Response.json(
      {
        success: true,
        message: "User account permanently deleted.",
        deletedUser: {
          id: String(target.id),
          fullName: target.full_name,
          email: target.email,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );

  } catch (error) {
    if (dbConnection) {
      await dbConnection.rollback();
    }

    console.error(
      "User deletion failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Unable to delete user account.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );

  } finally {
    if (dbConnection) {
      dbConnection.release();
    }
  }
}
