import { NextResponse } from "next/server";
import { resetPicnicToPdfDefault } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const state = await resetPicnicToPdfDefault();
    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    console.error("[POST /api/picnic/reset] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message: "Không thể khôi phục danh sách gốc trong MongoDB.",
      },
      { status: 500 }
    );
  }
}
