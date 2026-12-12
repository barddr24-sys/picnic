"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Loader2,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Users,
  Wallet,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  buildZaloSummaryText,
  computePicnicSummary,
  formatVnd,
  formatVndPlain,
  parseVndInput,
  type PicnicItem,
  type PicnicStateResponse,
  type PicnicTrip,
} from "@/lib/types";
import { PwaControls } from "@/components/PwaControls";

type FilterMode = "all" | "named" | "unpurchased" | "purchased";
type SyncStatus = "saved" | "saving" | "error";

interface PicnicBoardProps {
  initialState: PicnicStateResponse;
}

interface ToastState {
  message: string;
  variant: "success" | "error";
}

export function PicnicBoard({ initialState }: PicnicBoardProps) {
  const [trip, setTrip] = useState<PicnicTrip>(initialState.trip);
  const [items, setItems] = useState<PicnicItem[]>(initialState.items);

  // Filter & view state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  // Support PWA shortcut URL param (e.g. /?filter=unpurchased)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const f = params.get("filter");
    if (f === "unpurchased" || f === "purchased" || f === "named" || f === "all") {
      setFilterMode(f);
    }
  }, []);
  const [showBuyerColumn, setShowBuyerColumn] = useState<boolean>(() =>
    initialState.items.some((item) => item.buyer.trim().length > 0)
  );

  // Sync & loading states
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saved");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isAddingRow, setIsAddingRow] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Set<number>>(new Set());

  // Focused amount input map so user can type freely (e.g. "150k") before formatting on blur
  const [editingAmountMap, setEditingAmountMap] = useState<Record<number, string>>({});

  // Toast state (popover="manual" + aria-live fallback)
  const [toast, setToast] = useState<ToastState | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const toastRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Native <dialog> refs
  const resetDialogRef = useRef<HTMLDialogElement | null>(null);
  const shareDialogRef = useRef<HTMLDialogElement | null>(null);

  // Debounce timers per item id
  const patchTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const pendingPatchesRef = useRef<Map<number, Partial<PicnicItem>>>(new Map());
  const activeSavesCountRef = useRef(0);
  const tripTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live computed summary (stays instantaneous on every edit)
  const summary = useMemo(
    () => computePicnicSummary(items, trip.memberCount),
    [items, trip.memberCount]
  );

  // Existing buyer names for autocomplete <datalist>
  const knownBuyers = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      const b = item.buyer.trim();
      if (b) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [items]);

  // Filtered rows
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === "named" && !item.name.trim()) return false;
      if (filterMode === "purchased" && !item.isPurchased) return false;
      if (filterMode === "unpurchased" && (item.isPurchased || !item.name.trim())) {
        return false;
      }
      if (q) {
        const hay = `${item.sortOrder} ${item.name} ${item.quantity} ${item.buyer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterMode]);

  const zaloSummaryText = useMemo(
    () => buildZaloSummaryText(trip, items, summary),
    [trip, items, summary]
  );

  // Toast helper following Modern Web Guidance (popover="manual" + ariaNotify / aria-live fallback)
  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const el = toastRef.current;
    if (el) {
      try {
        if (typeof el.hidePopover === "function" && el.matches(":popover-open")) {
          el.hidePopover();
        }
      } catch {
        // Fallback when Popover API is unavailable
      }
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, variant: "success" | "error" = "success") => {
      // Do not surface toast behind an open modal dialog
      const anyModalOpen = Boolean(
        resetDialogRef.current?.open || shareDialogRef.current?.open
      );
      if (anyModalOpen) return;

      setToast({ message, variant });
      setLiveAnnouncement("");
      requestAnimationFrame(() => {
        setLiveAnnouncement(message);
        const docWithNotify = document as Document & {
          ariaNotify?: (text: string) => void;
        };
        if (typeof docWithNotify.ariaNotify === "function") {
          try {
            docWithNotify.ariaNotify(message);
          } catch {
            // Fall back to aria-live region
          }
        }
        const el = toastRef.current;
        if (el && typeof el.showPopover === "function") {
          try {
            if (!el.matches(":popover-open")) {
              el.showPopover();
            }
          } catch {
            // Ignore if already open
          }
        }
      });

      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = setTimeout(() => {
        // Pause auto-dismiss if keyboard focus is inside the toast
        if (toastRef.current && toastRef.current.contains(document.activeElement)) {
          return;
        }
        hideToast();
      }, 3600);
    },
    [hideToast]
  );

  // Light-dismiss fallback for <dialog closedby="any"> on browsers without closedBy support (e.g. Safari)
  useEffect(() => {
    if (typeof window === "undefined" || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialogs = [resetDialogRef.current, shareDialogRef.current].filter(
      (d): d is HTMLDialogElement => d !== null
    );
    const cleanups: Array<() => void> = [];

    const isOutside = (e: PointerEvent, dialog: HTMLDialogElement) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    for (const dialog of dialogs) {
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e, dialog);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e, dialog) && dialog.open) {
          dialog.close();
        }
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanups.push(() => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      });
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, []);

  // Reload fresh state from SQLite
  const reloadFromServer = useCallback(async () => {
    try {
      setSyncStatus("saving");
      const res = await fetch("/api/picnic", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Không thể tải dữ liệu từ MongoDB.");
      }
      const data: PicnicStateResponse = await res.json();
      setTrip(data.trip);
      setItems(data.items);
      if (res.headers.get("X-Picnic-From-Cache") === "1") {
        setSyncStatus("error");
        setSyncError("Đang ngoại tuyến — hiển thị dữ liệu đã đồng bộ gần nhất.");
      } else {
        setSyncStatus("saved");
        setSyncError(null);
      }
    } catch (err) {
      setSyncStatus("error");
      setSyncError(
        err instanceof Error ? err.message : "Lỗi kết nối cơ sở dữ liệu MongoDB."
      );
    }
  }, []);

  // Flush pending PATCH for an item to SQLite
  const flushItemPatch = useCallback(async (id: number) => {
    const existingTimer = patchTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      patchTimersRef.current.delete(id);
    }

    const patch = pendingPatchesRef.current.get(id);
    if (!patch || Object.keys(patch).length === 0) return;
    pendingPatchesRef.current.delete(id);

    activeSavesCountRef.current += 1;
    setSyncStatus("saving");
    setSyncError(null);

    try {
      const res = await fetch(`/api/picnic/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Không thể lưu thay đổi vào MongoDB.");
      }

      const data: { item: PicnicItem; state: PicnicStateResponse } = await res.json();
      setItems((prev) =>
        prev.map((row) =>
          row.id === id
            ? {
              ...data.item,
              // Preserve any newer un-flushed edits made while request was in flight
              ...(pendingPatchesRef.current.get(id) ?? {}),
            }
            : row
        )
      );

      activeSavesCountRef.current = Math.max(0, activeSavesCountRef.current - 1);
      if (activeSavesCountRef.current === 0) {
        setSyncStatus("saved");
      }
    } catch (err) {
      activeSavesCountRef.current = Math.max(0, activeSavesCountRef.current - 1);
      const msg =
        err instanceof Error ? err.message : "Lỗi lưu dữ liệu vào MongoDB.";
      setSyncStatus("error");
      setSyncError(msg);
      showToast(msg, "error");
    }
  }, [showToast]);

  // Queue an item field update with optional debounce
  const scheduleItemPatch = useCallback(
    (id: number, patch: Partial<PicnicItem>, immediate = false) => {
      setItems((prev) =>
        prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
      );

      const merged = { ...(pendingPatchesRef.current.get(id) ?? {}), ...patch };
      pendingPatchesRef.current.set(id, merged);

      const existingTimer = patchTimersRef.current.get(id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        patchTimersRef.current.delete(id);
      }

      if (immediate) {
        void flushItemPatch(id);
      } else {
        setSyncStatus("saving");
        const timer = setTimeout(() => {
          void flushItemPatch(id);
        }, 420);
        patchTimersRef.current.set(id, timer);
      }
    },
    [flushItemPatch]
  );

  // Update memberCount in SQLite
  const updateMemberCount = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(1, Math.min(200, Math.round(nextCount)));
      setTrip((prev) => ({ ...prev, memberCount: clamped }));
      setSyncStatus("saving");
      setSyncError(null);

      if (tripTimerRef.current) {
        clearTimeout(tripTimerRef.current);
      }
      tripTimerRef.current = setTimeout(async () => {
        try {
          const res = await fetch("/api/picnic/trip", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ memberCount: clamped }),
          });
          if (!res.ok) {
            throw new Error("Không thể cập nhật số người tham gia.");
          }
          const data: PicnicStateResponse = await res.json();
          setTrip(data.trip);
          setSyncStatus("saved");
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Lỗi lưu số người tham gia.";
          setSyncStatus("error");
          setSyncError(msg);
          showToast(msg, "error");
        }
      }, 300);
    },
    [showToast]
  );

  // Add a brand-new row to SQLite
  const handleAddRow = useCallback(async () => {
    if (isAddingRow) return;
    setIsAddingRow(true);
    setSyncStatus("saving");
    setSyncError(null);

    try {
      const res = await fetch("/api/picnic/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "",
          quantity: "",
          amount: 0,
          isPurchased: false,
          buyer: "",
          note: "",
        }),
      });
      if (!res.ok) {
        throw new Error("Không thể thêm dòng mới vào MongoDB.");
      }
      const data: { item: PicnicItem; state: PicnicStateResponse } = await res.json();
      setTrip(data.state.trip);
      setItems(data.state.items);
      setFilterMode("all");
      setSearchQuery("");
      setSyncStatus("saved");
      showToast(`Đã thêm dòng mới #${data.item.sortOrder} vào MongoDB.`);

      requestAnimationFrame(() => {
        const input = document.getElementById(`item-name-${data.item.id}`);
        if (input instanceof HTMLInputElement) {
          input.scrollIntoView({ behavior: "smooth", block: "center" });
          input.focus();
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi thêm dòng mới.";
      setSyncStatus("error");
      setSyncError(msg);
      showToast(msg, "error");
    } finally {
      setIsAddingRow(false);
    }
  }, [isAddingRow, showToast]);

  // Delete a row from SQLite
  const handleDeleteRow = useCallback(
    async (item: PicnicItem) => {
      if (deletingIds.has(item.id)) return;
      setDeletingIds((prev) => new Set(prev).add(item.id));
      setSyncStatus("saving");
      setSyncError(null);

      try {
        const res = await fetch(`/api/picnic/items/${item.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          throw new Error("Không thể xóa dòng này trong MongoDB.");
        }
        const data: PicnicStateResponse = await res.json();
        setTrip(data.trip);
        setItems(data.items);
        setSyncStatus("saved");
        showToast(
          item.name.trim()
            ? `Đã xóa "${item.name.trim()}" khỏi danh sách.`
            : `Đã xóa dòng #${item.sortOrder}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Lỗi xóa dòng.";
        setSyncStatus("error");
        setSyncError(msg);
        showToast(msg, "error");
      } finally {
        setDeletingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [deletingIds, showToast]
  );

  // Confirm reset to original 40 rows from File_picnic.pdf
  const handleConfirmReset = useCallback(async () => {
    if (isResetting) return;
    setIsResetting(true);
    setSyncStatus("saving");
    setSyncError(null);

    try {
      const res = await fetch("/api/picnic/reset", { method: "POST" });
      if (!res.ok) {
        throw new Error("Không thể khôi phục danh sách gốc.");
      }
      const data: PicnicStateResponse = await res.json();
      setTrip(data.trip);
      setItems(data.items);
      setEditingAmountMap({});
      setSearchQuery("");
      setFilterMode("all");
      setSyncStatus("saved");
      resetDialogRef.current?.close("reset");
      showToast("Đã khôi phục 40 dòng gốc theo file PDF!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi khôi phục danh sách.";
      setSyncStatus("error");
      setSyncError(msg);
      resetDialogRef.current?.close("cancel");
      showToast(msg, "error");
    } finally {
      setIsResetting(false);
    }
  }, [isResetting, showToast]);

  // Copy Zalo summary text
  const handleCopyZalo = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(zaloSummaryText);
      shareDialogRef.current?.close();
      showToast("Đã sao chép danh sách! Dán ngay vào nhóm Zalo nhé.");
    } catch {
      showToast("Trình duyệt không hỗ trợ copy tự động — hãy bôi đen và copy thủ công.", "error");
    }
  }, [zaloSummaryText, showToast]);

  // Keyboard Enter navigation between rows (IME-safe for Vietnamese Telex/VNI!)
  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      colPrefix: "item-name" | "item-qty" | "item-amount" | "item-buyer",
      rowIndex: number
    ) => {
      if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      e.currentTarget.blur();
      const nextRow = filteredItems[rowIndex + 1];
      if (nextRow) {
        const nextEl = document.getElementById(`${colPrefix}-${nextRow.id}`);
        if (nextEl instanceof HTMLInputElement) {
          nextEl.focus();
          nextEl.select();
        }
      }
    },
    [filteredItems]
  );

  // Jump to first blank row (e.g., #29) for quick entry
  const firstBlankRow = useMemo(
    () => items.find((item) => !item.name.trim()),
    [items]
  );

  const handleJumpToBlank = useCallback(() => {
    if (!firstBlankRow) {
      void handleAddRow();
      return;
    }
    setFilterMode("all");
    setSearchQuery("");
    requestAnimationFrame(() => {
      const el = document.getElementById(`item-name-${firstBlankRow.id}`);
      if (el instanceof HTMLInputElement) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
    });
  }, [firstBlankRow, handleAddRow]);

  const progressPercent =
    summary.namedCount > 0
      ? Math.round((summary.purchasedCount / summary.namedCount) * 100)
      : 0;

  return (
    <div className="min-h-dvh px-2 py-4 sm:px-5 sm:py-7">
      <main className="mx-auto max-w-[980px]">
        <article className="picnic-sheet">
          {/* HERO BANNER — Exact illustrated header from File_picnic.pdf Page 1 */}
          <header className="relative overflow-hidden border-b-[3px] border-[#d59a24] bg-[#7cd1ff]">
            <img
              src="/images/hero-header.jpg"
              alt="Đại Hội Thoát Ly Công Việc - Chiến Dịch Giải Cứu Dạ Dày - Danh sách tiếp tế lương thực cho chuyến Picnic 16/12. Phương châm: Lúc đi hết mình - Lúc ăn hết sức - Lúc về hết tiền!"
              className="block h-auto w-full select-none"
            />
            <h1 className="visually-hidden">
              {trip.title} — {trip.subtitle}
            </h1>
          </header>

          {/* LIVE STATUS & SUMMARY DASHBOARD */}
          <section
            aria-label="Tổng quan tiếp tế và chi phí"
            className="border-b-2 border-[#e6be5c] bg-gradient-to-b from-[#fffbe6] to-[#fff9d6] px-4 py-4 sm:px-6"
          >
            {/* Top sync indicator bar */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex items-center gap-2 text-[#784b22]">
                {syncStatus === "saving" && (
                  <span className="inline-flex items-center gap-1 text-[#b45309]" role="status">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Đang lưu...
                  </span>
                )}
                {syncStatus === "saved" && (
                  <span className="inline-flex items-center gap-1 text-[#1f6b2b]" role="status">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Đã lưu tự động
                  </span>
                )}
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                <PwaControls
                  onOnlineReconnect={() => void reloadFromServer()}
                  onNotify={showToast}
                />
                <button
                  type="button"
                  onClick={() => void reloadFromServer()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#d59a24]/60 bg-white px-2.5 py-1 text-xs font-bold text-[#5d3310] transition hover:bg-[#fff3b0]"
                  title="Tải lại dữ liệu mới nhất từ MongoDB"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đồng bộ</span>
                </button>
              </div>
            </div>

            {syncError && (
              <div
                role="alert"
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-red-400 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{syncError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void reloadFromServer()}
                  className="rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700"
                >
                  Thử tải lại
                </button>
              </div>
            )}

            {/* 3 KPI cards */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Card 1: Shopping Progress */}
              <div className="rounded-2xl border-2 border-[#9ccc65] bg-white/95 p-3.5 shadow-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#2e6b34]">
                    Tiến độ mua sắm
                  </span>
                  <span className="rounded-full bg-[#e8f5e9] px-2 py-0.5 text-xs font-extrabold text-[#1f6b2b]">
                    {progressPercent}%
                  </span>
                </div>
                <div className="mb-2 flex items-baseline gap-1.5">
                  <span className="font-display text-2xl font-extrabold text-[#1f6b2b]">
                    {summary.purchasedCount}
                  </span>
                  <span className="text-sm font-bold text-[#784b22]">
                    / {summary.namedCount} món đã mua
                  </span>
                </div>
                <progress
                  className="picnic-progress"
                  value={summary.purchasedCount}
                  max={Math.max(1, summary.namedCount)}
                  aria-label={`Tiến độ mua sắm: ${summary.purchasedCount} trên ${summary.namedCount} món`}
                />
                <p className="mt-1.5 text-xs font-medium text-[#784b22]">
                  {summary.unpurchasedNamedCount === 0 && summary.namedCount > 0
                    ? "Tuyệt vời! Đã gom đủ toàn bộ lương thực!"
                    : `Còn ${summary.unpurchasedNamedCount} món chưa mua`}
                </p>
              </div>

              {/* Card 2: Total Money */}
              <div className="rounded-2xl border-2 border-[#f4b93a] bg-white/95 p-3.5 shadow-xs">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#9a5508]">
                    Tổng tiền tiếp tế
                  </span>
                  <Wallet className="h-4 w-4 text-[#d97706]" aria-hidden="true" />
                </div>
                <div className="font-display text-2xl font-extrabold text-[#b91c1c] tabular-nums">
                  {formatVnd(summary.totalAmount)}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                  <span className="text-[#1f6b2b]">
                    Đã chi: <strong>{formatVnd(summary.purchasedAmount)}</strong>
                  </span>
                  <span className="text-[#9a5508]">
                    Chưa mua: <strong>{formatVnd(summary.remainingAmount)}</strong>
                  </span>
                </div>
              </div>

              {/* Card 3: Split per person (Campuchia) */}
              <div className="rounded-2xl border-2 border-[#64b5f6] bg-white/95 p-3.5 shadow-xs">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#1565c0]">
                    Chia đều đầu người
                  </span>
                  <Users className="h-4 w-4 text-[#1e88e5]" aria-hidden="true" />
                </div>
                <div className="font-display text-2xl font-extrabold text-[#0d47a1] tabular-nums">
                  {formatVnd(summary.perPersonAmount)}
                  <span className="ml-1 text-xs font-bold text-[#5c7ba6]">/ người</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs font-bold text-[#4c260a]">Số người:</span>
                  <div className="no-print inline-flex items-center overflow-hidden rounded-lg border border-[#90caf9] bg-[#f0f7ff]">
                    <button
                      type="button"
                      onClick={() => updateMemberCount(trip.memberCount - 1)}
                      disabled={trip.memberCount <= 1}
                      aria-label="Giảm số người"
                      className="flex h-8 w-8 items-center justify-center text-[#0d47a1] transition hover:bg-[#dbeafe] disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Số người tham gia"
                      value={trip.memberCount}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^\d]/g, "");
                        if (digits) {
                          updateMemberCount(Number.parseInt(digits, 10));
                        }
                      }}
                      className="w-11 bg-white py-1 text-center text-sm font-extrabold text-[#0d47a1] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateMemberCount(trip.memberCount + 1)}
                      aria-label="Tăng số người"
                      className="flex h-8 w-8 items-center justify-center text-[#0d47a1] transition hover:bg-[#dbeafe]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <span className="hidden text-xs font-bold text-[#0d47a1] print:inline">
                    {trip.memberCount} người
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* INTERACTIVE TOOLBAR (Hidden when printing) */}
          <section
            aria-label="Công cụ lọc và thao tác danh sách"
            className="no-print border-b-2 border-[#e6be5c]/80 bg-[#fffef5] px-4 py-3.5 sm:px-6"
          >
            <div className="flex flex-col gap-3">
              {/* Row 1: Search + Filter pills */}
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <search className="relative flex-1 lg:max-w-xs">
                  <label htmlFor="picnic-search" className="visually-hidden">
                    Tìm kiếm mặt hàng trong danh sách picnic
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9a6b2f]"
                    aria-hidden="true"
                  />
                  <input
                    id="picnic-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mặt hàng, số lượng, người mua..."
                    className="min-h-[42px] w-full rounded-xl border-2 border-[#e5bd5a] bg-white py-2 pr-9 pl-9 text-base font-medium text-[#4c260a] placeholder:text-[#b69874] focus:border-[#2e8b3c] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[#8a6c4b] hover:bg-[#fff3b0]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </search>

                {/* Filter buttons */}
                <div
                  role="group"
                  aria-label="Lọc theo trạng thái mua hàng"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      { id: "all", label: `Tất cả (${items.length})` },
                      { id: "named", label: `Có tên (${summary.namedCount})` },
                      {
                        id: "unpurchased",
                        label: `Chưa mua (${summary.unpurchasedNamedCount})`,
                      },
                      {
                        id: "purchased",
                        label: `Đã mua (${summary.purchasedCount})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = filterMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilterMode(tab.id)}
                        className={`min-h-[38px] rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition sm:text-sm ${active
                            ? "border-[#1f6b2b] bg-[#2e8b3c] text-white shadow-xs"
                            : "border-[#e5bd5a] bg-white text-[#5d3310] hover:bg-[#fff6c2]"
                          }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2: Action buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleJumpToBlank}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#1f6b2b] bg-[#2e8b3c] px-3.5 py-1.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#23722f]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {firstBlankRow
                      ? `Điền dòng trống (#${firstBlankRow.sortOrder})`
                      : "Thêm món mới"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleAddRow()}
                  disabled={isAddingRow}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#d59a24] bg-[#fff4b3] px-3 py-1.5 text-sm font-bold text-[#4c260a] transition hover:bg-[#ffeb85] disabled:opacity-60"
                >
                  {isAddingRow ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Thêm dòng #{items.length + 1}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={showBuyerColumn}
                  onClick={() => setShowBuyerColumn((v) => !v)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-sm font-bold transition ${showBuyerColumn
                      ? "border-[#1565c0] bg-[#e3f2fd] text-[#0d47a1]"
                      : "border-[#d8c39e] bg-white text-[#5d3310] hover:bg-[#fff8d6]"
                    }`}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>{showBuyerColumn ? "Ẩn cột Người mua" : "Phân công Người mua"}</span>
                </button>

                <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                  <button
                    type="button"
                    onClick={() => shareDialogRef.current?.showModal()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#0284c7] bg-[#e0f2fe] px-3 py-1.5 text-sm font-bold text-[#075985] transition hover:bg-[#bae6fd]"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>Gửi Zalo</span>
                  </button>

                  <a
                    href="/api/picnic/export"
                    download="danh-sach-picnic-16-12.csv"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#16a34a] bg-[#dcfce7] px-3 py-1.5 text-sm font-bold text-[#166534] transition hover:bg-[#bbf7d0]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Excel</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#d59a24] bg-white px-3 py-1.5 text-sm font-bold text-[#5d3310] transition hover:bg-[#fff6c2]"
                  >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    <span>In / PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => resetDialogRef.current?.showModal()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-red-300 bg-white px-3 py-1.5 text-sm font-bold text-red-700 transition hover:bg-red-50"
                    title="Khôi phục danh sách gốc theo file PDF"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Gốc PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* MAIN CHECKLIST TABLE — Faithful to File_picnic.pdf Pages 1 & 2 */}
          <section className="px-3 py-4 sm:px-6 sm:py-5">
            <p className="no-print mb-2.5 text-xs font-medium text-[#784b22]">
              Mẹo nhập nhanh: Gõ trực tiếp vào từng ô (ví dụ cột Thành tiền có thể nhập{" "}
              <kbd className="rounded border border-[#d59a24]/60 bg-[#fff7cc] px-1.5 py-0.5 font-bold text-[#4c260a]">
                150k
              </kbd>{" "}
              hoặc{" "}
              <kbd className="rounded border border-[#d59a24]/60 bg-[#fff7cc] px-1.5 py-0.5 font-bold text-[#4c260a]">
                150000
              </kbd>
              ), nhấn{" "}
              <kbd className="rounded border border-[#d59a24]/60 bg-[#fff7cc] px-1.5 py-0.5 font-bold text-[#4c260a]">
                Enter
              </kbd>{" "}
              để xuống dòng tiếp theo. Mọi thay đổi tự động lưu vào MongoDB.
            </p>

            {/* Buyer autocomplete suggestions */}
            <datalist id="picnic-buyers-list">
              {knownBuyers.map((buyer) => (
                <option key={buyer} value={buyer} />
              ))}
            </datalist>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="picnic-table-caption"
              className="picnic-table-region"
            >
              <table className="picnic-table">
                <caption id="picnic-table-caption" className="visually-hidden">
                  Danh sách tiếp tế lương thực cho chuyến Picnic 16/12 gồm STT, Tên mặt hàng, Số lượng, Thành tiền và trạng thái Đã mua
                </caption>

                <thead>
                  <tr>
                    <th scope="col" className="w-[62px]">
                      STT
                    </th>
                    <th scope="col" className={showBuyerColumn ? "w-[31%]" : "w-[38%]"}>
                      Tên mặt hàng
                    </th>
                    <th scope="col" className={showBuyerColumn ? "w-[17%]" : "w-[21%]"}>
                      Số lượng
                    </th>
                    <th scope="col" className={showBuyerColumn ? "w-[18%]" : "w-[21%]"}>
                      Thành tiền
                    </th>
                    {showBuyerColumn && (
                      <th scope="col" className="w-[16%]">
                        Người mua
                      </th>
                    )}
                    <th scope="col" className="w-[96px]">
                      Đã mua
                    </th>
                    <th scope="col" className="no-print w-[46px]">
                      <span className="visually-hidden">Xóa</span>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={showBuyerColumn ? 7 : 6}
                        className="py-10 text-center text-sm font-semibold text-[#784b22]"
                      >
                        Không có mặt hàng nào khớp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item, rowIndex) => {
                      const isBlank = !item.name.trim();
                      const isEditingAmount = Object.prototype.hasOwnProperty.call(
                        editingAmountMap,
                        item.id
                      );
                      const displayedAmount = isEditingAmount
                        ? editingAmountMap[item.id]
                        : item.amount > 0
                          ? formatVnd(item.amount)
                          : "";

                      return (
                        <tr
                          key={item.id}
                          className={`${item.isPurchased ? "is-purchased" : ""} ${isBlank ? "is-blank-row" : ""
                            }`}
                        >
                          <th scope="row" className="cell-stt">
                            {item.sortOrder}
                          </th>

                          <td data-label="Tên mặt hàng">
                            <input
                              id={`item-name-${item.id}`}
                              type="text"
                              value={item.name}
                              enterKeyHint="next"
                              aria-label={`Tên mặt hàng số ${item.sortOrder}`}
                              placeholder="Nhập tên mặt hàng..."
                              onChange={(e) =>
                                scheduleItemPatch(item.id, { name: e.target.value })
                              }
                              onBlur={() => void flushItemPatch(item.id)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, "item-name", rowIndex)
                              }
                              className={`cell-input ${item.isPurchased && item.name.trim()
                                  ? "is-purchased-name"
                                  : ""
                                }`}
                            />
                          </td>

                          <td data-label="Số lượng">
                            <input
                              id={`item-qty-${item.id}`}
                              type="text"
                              value={item.quantity}
                              enterKeyHint="next"
                              aria-label={`Số lượng cho ${item.name || `mục ${item.sortOrder}`}`}
                              placeholder="VD: 2 kg, 1 thùng..."
                              onChange={(e) =>
                                scheduleItemPatch(item.id, { quantity: e.target.value })
                              }
                              onBlur={() => void flushItemPatch(item.id)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, "item-qty", rowIndex)
                              }
                              className="cell-input text-center max-[639px]:text-left"
                            />
                          </td>

                          <td data-label="Thành tiền">
                            <input
                              id={`item-amount-${item.id}`}
                              type="text"
                              inputMode="numeric"
                              enterKeyHint="next"
                              value={displayedAmount}
                              aria-label={`Thành tiền cho ${item.name || `mục ${item.sortOrder}`}`}
                              placeholder="0 đ"
                              onFocus={() => {
                                setEditingAmountMap((prev) => ({
                                  ...prev,
                                  [item.id]: formatVndPlain(item.amount),
                                }));
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingAmountMap((prev) => ({
                                  ...prev,
                                  [item.id]: raw,
                                }));
                                const parsed = parseVndInput(raw);
                                scheduleItemPatch(item.id, { amount: parsed });
                              }}
                              onBlur={() => {
                                setEditingAmountMap((prev) => {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                                void flushItemPatch(item.id);
                              }}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, "item-amount", rowIndex)
                              }
                              className="cell-input cell-input-amount"
                            />
                          </td>

                          {showBuyerColumn && (
                            <td data-label="Người mua">
                              <input
                                id={`item-buyer-${item.id}`}
                                type="text"
                                list="picnic-buyers-list"
                                enterKeyHint="next"
                                value={item.buyer}
                                aria-label={`Người mua cho ${item.name || `mục ${item.sortOrder}`}`}
                                placeholder="Tên người mua..."
                                onChange={(e) =>
                                  scheduleItemPatch(item.id, { buyer: e.target.value })
                                }
                                onBlur={() => void flushItemPatch(item.id)}
                                onKeyDown={(e) =>
                                  handleCellKeyDown(e, "item-buyer", rowIndex)
                                }
                                className="cell-input"
                              />
                            </td>
                          )}

                          <td
                            data-label="Đã mua"
                            className="cell-purchased text-center"
                          >
                            <label className="picnic-check-wrap">
                              <input
                                type="checkbox"
                                checked={item.isPurchased}
                                aria-label={`Đánh dấu đã mua ${item.name || `mục ${item.sortOrder}`}`}
                                onChange={(e) =>
                                  scheduleItemPatch(
                                    item.id,
                                    { isPurchased: e.target.checked },
                                    true
                                  )
                                }
                                className="picnic-checkbox"
                              />
                            </label>
                          </td>

                          <td className="cell-actions no-print text-center">
                            <button
                              type="button"
                              onClick={() => void handleDeleteRow(item)}
                              disabled={deletingIds.has(item.id)}
                              aria-label={`Xóa dòng ${item.sortOrder}${item.name ? `: ${item.name}` : ""}`}
                              title="Xóa dòng này"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#a4835b] transition hover:bg-red-100 hover:text-red-700 disabled:opacity-40"
                            >
                              {deletingIds.has(item.id) ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {/* Iconic Tổng tiền footer row matching File_picnic.pdf Page 2 */}
                <tfoot id="tong-tien">
                  <tr>
                    <td colSpan={3} className="total-label-cell">
                      Tổng tiền
                    </td>
                    <td
                      colSpan={showBuyerColumn ? 4 : 3}
                      className="total-value-cell"
                    >
                      <div>{formatVnd(summary.totalAmount)}</div>
                      {trip.memberCount > 1 && summary.totalAmount > 0 && (
                        <div className="mt-0.5 text-xs font-bold text-[#784b22]">
                          Chia {trip.memberCount} người ≈{" "}
                          {formatVnd(summary.perPersonAmount)} / người
                        </div>
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Quick Add Row Button right under the table */}
            <div className="no-print mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => void handleAddRow()}
                disabled={isAddingRow}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-dashed border-[#c99228] bg-[#fffbe6] px-4 py-2 text-sm font-bold text-[#5d3310] transition hover:border-[#2e8b3c] hover:bg-[#e9f9ec] hover:text-[#1f6b2b]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm dòng mới (#{items.length + 1})</span>
              </button>
            </div>

            {/* BUYER SETTLEMENT SUMMARY (only appears when buyer + amount data exist) */}
            {summary.buyerSummaries.length > 0 && (
              <section
                aria-label="Tổng kết chi tiêu theo người mua"
                className="mt-5 rounded-2xl border-2 border-[#90caf9] bg-[#f4faff] p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-lg font-extrabold text-[#0d47a1]">
                    <Users className="h-5 w-5" aria-hidden="true" />
                    <span>Tổng kết theo người mua (Campuchia)</span>
                  </h2>
                  <span className="rounded-full bg-[#dbeafe] px-3 py-1 text-xs font-bold text-[#1e40af]">
                    Mức chia đều: {formatVnd(summary.perPersonAmount)} / người
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {summary.buyerSummaries.map((entry) => {
                    const diff = entry.totalPaid - summary.perPersonAmount;
                    return (
                      <div
                        key={entry.buyer}
                        className="rounded-xl border border-[#bfdbfe] bg-white p-3 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1e293b]">{entry.buyer}</span>
                          <span className="text-xs font-semibold text-[#64748b]">
                            {entry.itemCount} món
                          </span>
                        </div>
                        <div className="mt-1 font-display text-lg font-extrabold text-[#0d47a1] tabular-nums">
                          Đã chi: {formatVnd(entry.totalPaid)}
                        </div>
                        <div
                          className={`mt-1 text-xs font-bold ${diff >= 0 ? "text-[#15803d]" : "text-[#c2410c]"
                            }`}
                        >
                          {diff > 0
                            ? `Nhận lại: +${formatVnd(diff)}`
                            : diff < 0
                              ? `Cần bù thêm: ${formatVnd(Math.abs(diff))}`
                              : "Vừa đủ phần chia đều!"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </section>

          {/* PAGE 2 JOYFUL ARTWORK — "Cùng nhau picnic thật vui nhé!" + Meadow Footer */}
          <footer className="overflow-hidden border-t-[3px] border-[#d59a24] bg-[#dff7c8]">
            <img
              src="/images/banner-vui.jpg"
              alt="Cùng nhau picnic thật vui nhé! Nhóm bạn nướng BBQ bên lều cam và hồ nước"
              className="block h-auto w-full select-none"
              loading="lazy"
            />
            <img
              src="/images/footer-meadow.jpg"
              alt="Thảm cỏ xanh cùng miếng dưa hấu và giỏ picnic caro đỏ"
              className="block h-auto w-full select-none"
              loading="lazy"
            />
          </footer>
        </article>
      </main>

      {/* NATIVE <dialog> — ZALO SHARE PREVIEW */}
      <dialog
        ref={shareDialogRef}
        closedby="any"
        aria-labelledby="share-dialog-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
        className="picnic-dialog"
      >
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h1
              id="share-dialog-title"
              className="font-display text-xl font-extrabold text-[#4c260a]"
            >
              Sao chép gửi nhóm Zalo / Messenger
            </h1>
            <button
              type="button"
              onClick={() => shareDialogRef.current?.close()}
              aria-label="Đóng hộp thoại chia sẻ"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#784b22] hover:bg-[#fff3b0]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <p className="mb-2.5 text-sm text-[#784b22]">
            Bản tóm tắt đã tự động cập nhật tiến độ mua sắm, tổng tiền và chia đều đầu người:
          </p>

          <textarea
            readOnly
            rows={12}
            value={zaloSummaryText}
            aria-label="Nội dung tóm tắt danh sách picnic để gửi Zalo"
            className="w-full rounded-xl border-2 border-[#e5bd5a] bg-white p-3 font-mono text-xs leading-relaxed text-[#3b210b]"
          />

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => shareDialogRef.current?.close()}
              className="min-h-[42px] rounded-xl border-2 border-[#d59a24] bg-white px-4 py-2 text-sm font-bold text-[#5d3310] hover:bg-[#fff6c2]"
            >
              Đóng
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => void handleCopyZalo()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#1f6b2b] bg-[#2e8b3c] px-4 py-2 text-sm font-bold text-white hover:bg-[#23722f]"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Sao chép toàn bộ</span>
            </button>
          </div>
        </div>
      </dialog>

      {/* NATIVE <dialog> — CONFIRM RESET TO PDF DEFAULT */}
      <dialog
        ref={resetDialogRef}
        closedby="any"
        aria-labelledby="reset-dialog-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
        className="picnic-dialog"
      >
        <div className="p-5">
          <div className="mb-2 flex items-center gap-2.5 text-red-700">
            <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
            <h1 id="reset-dialog-title" className="font-display text-xl font-extrabold">
              Khôi phục danh sách gốc?
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-[#5d3310]">
            Thao tác này sẽ đưa cơ sở dữ liệu MongoDB về đúng <strong>40 dòng gốc</strong>{" "}
            trong file <strong>File_picnic.pdf</strong> (28 món có sẵn + 12 dòng trống) và
            xóa các thông tin số lượng, thành tiền, trạng thái đã mua hiện tại.
          </p>

          <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="submit"
              value="cancel"
              autoFocus
              className="min-h-[42px] rounded-xl border-2 border-[#d59a24] bg-white px-4 py-2 text-sm font-bold text-[#4c260a] hover:bg-[#fff6c2]"
            >
              Hủy, giữ nguyên
            </button>
            <button
              type="button"
              disabled={isResetting}
              onClick={() => void handleConfirmReset()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-red-700 bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {isResetting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Khôi phục ngay</span>
            </button>
          </form>
        </div>
      </dialog>

      {/* TOAST REGION (popover="manual" + aria-live fallback) */}
      <div role="region" aria-label="Thông báo hệ thống" className="no-print">
        <div
          ref={toastRef}
          popover="manual"
          className={`picnic-toast ${toast?.variant === "error" ? "is-error" : ""}`}
        >
          {toast?.variant === "error" ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          ) : (
            <Check className="h-4 w-4 shrink-0 text-[#2e8b3c]" aria-hidden="true" />
          )}
          <span className="flex-1">{toast?.message}</span>
          <button
            type="button"
            onClick={hideToast}
            aria-label="Đóng thông báo"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="visually-hidden">Thông báo trạng thái</p>
        <div aria-live="polite" className="visually-hidden">
          {liveAnnouncement}
        </div>
      </div>
    </div>
  );
}

