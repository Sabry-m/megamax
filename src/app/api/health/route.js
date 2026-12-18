
import { connection } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  await connection();

  try {
    const db = getDb();

    await db.execute("SELECT 1");

    return Response.json(
      {
        success: true,
        application: "MEGAMAX V2",
        backend: "Connected",
        database: "Connected",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error(
      "Database connection failed:",
      error.code || "UNKNOWN"
    );

    return Response.json(
      {
        success: false,
        message: "Database connection failed",
      },
      { status: 503 }
    );
  }
}
