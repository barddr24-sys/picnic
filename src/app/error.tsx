"use client";

import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-8">
      <div className="picnic-sheet w-full max-w-lg p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-[#4c260a]">
          Không thể kết nối cơ sở dữ liệu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#784b22]">
          Ứng dụng hiện chưa kết nối được tới MongoDB. Nếu bạn đang chạy trên Vercel,
          hãy kiểm tra lại biến môi trường{" "}
          <code className="rounded bg-[#fff3b0] px-1.5 py-0.5 font-bold">
            MONGODB_URI
          </code>{" "}
          và quyền truy cập IP (<code className="rounded bg-[#fff3b0] px-1.5 py-0.5 font-bold">0.0.0.0/0</code>) trong MongoDB Atlas.
        </p>
        {error?.digest && (
          <p className="mt-2 font-mono text-xs text-[#8a6c4b]">
            Mã lỗi: {error.digest}
          </p>
        )}
        <button
          type="button"
          onClick={() => reset()}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#1f6b2b] bg-[#2e8b3c] px-5 py-2 text-sm font-bold text-white hover:bg-[#23722f]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử tải lại</span>
        </button>
      </div>
    </div>
  );
}

