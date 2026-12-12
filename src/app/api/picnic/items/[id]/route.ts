import { NextResponse } from "next/server";
import { deleteItem, updateItem } from "@/lib/db";
import { updateItemSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) return null;
  const parsed = Number.parseInt(rawId, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    if (!id) {
      return NextResponse.json(
        { error: "INVALID_ID", message: "Mã mặt hàng không hợp lệ." },
        { status: 400 }
      );
    }

    const body: unknown = await request.json();
    const parsed = updateItemSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          message: "Dữ liệu cập nhật mặt hàng không hợp lệ.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const updated = await updateItem(id, parsed.data);
    if (!updated) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy mặt hàng này." },
        { status: 404 }
      );
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("[PATCH /api/picnic/items/[id]] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message: "Không thể lưu thay đổi mặt hàng vào MongoDB.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    if (!id) {
      return NextResponse.json(
        { error: "INVALID_ID", message: "Mã mặt hàng không hợp lệ." },
        { status: 400 }
      );
    }

    const state = await deleteItem(id);
    if (!state) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy mặt hàng để xóa." },
        { status: 404 }
      );
    }

    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    console.error("[DELETE /api/picnic/items/[id]] MongoDB error:", error);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message: "Không thể xóa mặt hàng trong MongoDB.",
      },
      { status: 500 }
    );
  }
}
