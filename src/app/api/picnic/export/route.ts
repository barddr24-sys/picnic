import { exportPicnicCsv } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const csv = await exportPicnicCsv();
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="danh-sach-picnic-16-12.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[GET /api/picnic/export] MongoDB error:", error);
    return new Response(
      JSON.stringify({
        error: "EXPORT_FAILED",
        message: "Không thể xuất file CSV từ MongoDB.",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }
}
