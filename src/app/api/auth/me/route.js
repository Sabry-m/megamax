import "server-only";

import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  await connection();

  try {
    const user = await getCurrentUser();

    if (!user) {
      return Response.json(
        {
          success: false,
          authenticated: false,
          message: "Not authenticated.",
        },
        {
          status: 401,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    return Response.json(
      {
        success: true,
        authenticated: true,
        user: {
          id: user.id,
          fullName: user.full_name,
          email: user.email,
          status: user.status,
          role: user.role_name,
          roleCode: user.role_code,
          mustChangePassword: Boolean(
            user.must_change_password
          ),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error(
      "Current user check failed:",
      error.message || error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        authenticated: false,
        message: "Unable to verify authentication.",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
