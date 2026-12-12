import { NextResponse } from "next/server";
import { updateTrip } from "@/lib/db";
import { updateTripSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = updateTripSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          message: "Thông tin chuyến đi không hợp lệ.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const state = await updateTrip(parsed.data);
    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    console.error("[PATCH /api/picnic/trip] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message: "Không thể cập nhật thông tin chuyến đi vào MongoDB.",
      },
      { status: 500 }
    );
  }
}
