import { NextResponse } from "next/server";
import { getPicnicState } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getPicnicState();
    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    console.error("[GET /api/picnic] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "DB_UNAVAILABLE",
        message: "Không thể đọc dữ liệu từ cơ sở dữ liệu MongoDB.",
      },
      { status: 500 }
    );
  }
}
