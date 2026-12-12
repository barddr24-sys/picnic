import { NextResponse } from "next/server";
import { createItem } from "@/lib/db";
import { createItemSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => ({}));
    const parsed = createItemSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          message: "Dữ liệu mặt hàng không hợp lệ.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const result = await createItem(parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("[POST /api/picnic/items] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message: "Không thể thêm mặt hàng mới vào MongoDB.",
      },
      { status: 500 }
    );
  }
}
