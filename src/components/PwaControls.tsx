"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, Share, Smartphone, WifiOff, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PwaControlsProps {
  onOnlineReconnect?: () => void;
  onNotify?: (message: string, variant?: "success" | "error") => void;
}

export function PwaControls({ onOnlineReconnect, onNotify }: PwaControlsProps) {
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const iosDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Detect standalone PWA mode
    const navStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    const mqStandalone = window.matchMedia("(display-mode: standalone)").matches;
    setIsStandalone(navStandalone || mqStandalone);

    // Detect iOS Safari (which uses Share -> Add to Home Screen instead of beforeinstallprompt)
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    setIsIosSafari(isIos && isSafari);

    // Initial network status
    setIsOffline(!window.navigator.onLine);

    const handleOnline = () => {
      setIsOffline(false);
      onNotify?.("Đã có mạng trở lại — đang đồng bộ dữ liệu từ MongoDB.");
      onOnlineReconnect?.();
    };
    const handleOffline = () => {
      setIsOffline(true);
      onNotify?.(
        "Đang mất kết nối mạng. Cần kết nối lại để lưu thay đổi vào MongoDB.",
        "error"
      );
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstallEvent(null);
      setIsStandalone(true);
      onNotify?.("Đã cài đặt ứng dụng Picnic 16/12 lên thiết bị!");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    // Register Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(() => setSwReady(true))
        .catch((err) => {
          console.error("[PWA] Service Worker registration failed:", err);
        });
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [onNotify, onOnlineReconnect]);

  // Light-dismiss fallback for Safari on iOS dialog
  useEffect(() => {
    if (typeof window === "undefined" || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = iosDialogRef.current;
    if (!dialog) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === "accepted") {
        setInstallEvent(null);
      }
    } catch (err) {
      console.error("[PWA] Install prompt failed:", err);
    }
  }, [installEvent]);

  return (
    <>
      <div className="no-print flex flex-wrap items-center gap-1.5">
        {isOffline && (
          <span
            role="status"
            className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700"
          >
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ngoại tuyến</span>
          </span>
        )}

        {isStandalone ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#2e8b3c]/40 bg-[#e8f5e9] px-2.5 py-1 text-xs font-bold text-[#1f6b2b]">
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>App PWA</span>
          </span>
        ) : installEvent ? (
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="inline-flex items-center gap-1 rounded-full border-2 border-[#1f6b2b] bg-[#2e8b3c] px-3 py-1 text-xs font-bold text-white shadow-xs transition hover:bg-[#23722f]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cài đặt App</span>
          </button>
        ) : isIosSafari ? (
          <button
            type="button"
            onClick={() => iosDialogRef.current?.showModal()}
            className="inline-flex items-center gap-1 rounded-full border border-[#0284c7] bg-[#e0f2fe] px-2.5 py-1 text-xs font-bold text-[#075985] transition hover:bg-[#bae6fd]"
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cài App (iOS)</span>
          </button>
        ) : swReady ? (
          <span
            className="inline-flex items-center gap-1 rounded-full border border-[#d59a24]/50 bg-white/80 px-2.5 py-1 text-xs font-bold text-[#784b22]"
            title="Ứng dụng đã sẵn sàng cài đặt từ thanh địa chỉ trình duyệt"
          >
            <Smartphone className="h-3.5 w-3.5 text-[#2e8b3c]" aria-hidden="true" />
            <span>PWA sẵn sàng</span>
          </span>
        ) : null}
      </div>

      {/* Native <dialog> — iOS Add to Home Screen instructions */}
      <dialog
        ref={iosDialogRef}
        closedby="any"
        aria-labelledby="ios-install-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
        className="picnic-dialog"
      >
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h1
              id="ios-install-title"
              className="font-display text-xl font-extrabold text-[#4c260a]"
            >
              Cài Picnic 16/12 lên iPhone / iPad
            </h1>
            <button
              type="button"
              onClick={() => iosDialogRef.current?.close()}
              aria-label="Đóng hướng dẫn cài đặt"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#784b22] hover:bg-[#fff3b0]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <ol className="space-y-3 text-sm leading-relaxed text-[#5d3310]">
            <li className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2e8b3c] text-xs font-extrabold text-white">
                1
              </span>
              <span>
                Nhấn nút{" "}
                <strong className="inline-flex items-center gap-1 text-[#075985]">
                  Chia sẻ <Share className="inline h-4 w-4" aria-hidden="true" />
                </strong>{" "}
                ở thanh công cụ phía dưới trình duyệt Safari.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2e8b3c] text-xs font-extrabold text-white">
                2
              </span>
              <span>
                Cuộn xuống chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong> rồi
                nhấn <strong>Thêm</strong> để mở toàn màn hình như ứng dụng thật.
              </span>
            </li>
          </ol>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => iosDialogRef.current?.close()}
              className="min-h-[42px] rounded-xl border-2 border-[#1f6b2b] bg-[#2e8b3c] px-4 py-2 text-sm font-bold text-white hover:bg-[#23722f]"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

