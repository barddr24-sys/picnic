export interface PicnicTrip {
  id: number;
  title: string;
  subtitle: string;
  motto: string;
  tripDate: string;
  memberCount: number;
  updatedAt: string;
}

export interface PicnicItem {
  id: number;
  tripId: number;
  sortOrder: number;
  name: string;
  quantity: string;
  amount: number;
  isPurchased: boolean;
  buyer: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface BuyerSummary {
  buyer: string;
  totalPaid: number;
  itemCount: number;
}

export interface PicnicSummary {
  totalRows: number;
  namedCount: number;
  purchasedCount: number;
  unpurchasedNamedCount: number;
  totalAmount: number;
  purchasedAmount: number;
  remainingAmount: number;
  perPersonAmount: number;
  buyerSummaries: BuyerSummary[];
}

export interface PicnicStateResponse {
  trip: PicnicTrip;
  items: PicnicItem[];
  summary: PicnicSummary;
}

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `${safe.toLocaleString("vi-VN")} đ`;
}

export function formatVndPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  if (safe === 0) return "";
  return safe.toLocaleString("vi-VN");
}

/**
 * Formats VND input with live thousand separators (e.g. "70000" -> "70.000")
 * while keeping shorthand inputs like "150k" or "1.5tr" editable without interference.
 */
export function formatLiveVndInput(raw: string): string {
  if (!raw) return "";
  // Keep shorthand text (e.g. "150k", "1.5tr") untouched until blur/save
  if (/[a-zA-ZÀ-ỹ]/.test(raw)) {
    return raw;
  }
  const digitsOnly = raw.replace(/[^\d]/g, "");
  if (!digitsOnly) return "";
  const parsed = Math.min(Number.parseInt(digitsOnly, 10), 1_000_000_000);
  if (!Number.isFinite(parsed) || parsed <= 0) return "";
  return parsed.toLocaleString("vi-VN");
}

/**
 * Parses flexible Vietnamese currency input into an integer VND amount.
 * Examples:
 *  "150000" -> 150000
 *  "150.000" -> 150000
 *  "150,000 đ" -> 150000
 *  "150k" -> 150000
 *  "1.5tr" / "1,5tr" -> 1500000
 */
export function parseVndInput(raw: string): number {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!cleaned) return 0;

  const trMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)(tr|trieu|triệu)$/);
  if (trMatch) {
    const num = Number(trMatch[1].replace(",", "."));
    return Number.isFinite(num) ? Math.max(0, Math.round(num * 1_000_000)) : 0;
  }

  const kMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)(k|nghin|nghìn|ngan|ngàn)$/);
  if (kMatch) {
    const num = Number(kMatch[1].replace(",", "."));
    return Number.isFinite(num) ? Math.max(0, Math.round(num * 1_000)) : 0;
  }

  const digitsOnly = cleaned.replace(/[^\d]/g, "");
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, 1_000_000_000);
}

export function computePicnicSummary(
  items: PicnicItem[],
  memberCount: number
): PicnicSummary {
  const namedItems = items.filter((item) => item.name.trim().length > 0);
  const purchasedNamed = namedItems.filter((item) => item.isPurchased);

  let totalAmount = 0;
  let purchasedAmount = 0;
  const buyerMap = new Map<string, { totalPaid: number; itemCount: number }>();

  for (const item of items) {
    const amt = Math.max(0, Math.round(item.amount || 0));
    totalAmount += amt;
    if (item.isPurchased) {
      purchasedAmount += amt;
    }
    const buyerName = item.buyer.trim();
    if (buyerName && amt > 0) {
      const current = buyerMap.get(buyerName) ?? { totalPaid: 0, itemCount: 0 };
      current.totalPaid += amt;
      current.itemCount += 1;
      buyerMap.set(buyerName, current);
    }
  }

  const safeMembers = Math.max(1, Math.round(memberCount || 1));
  const buyerSummaries: BuyerSummary[] = Array.from(buyerMap.entries())
    .map(([buyer, stats]) => ({
      buyer,
      totalPaid: stats.totalPaid,
      itemCount: stats.itemCount,
    }))
    .sort((a, b) => b.totalPaid - a.totalPaid);

  return {
    totalRows: items.length,
    namedCount: namedItems.length,
    purchasedCount: purchasedNamed.length,
    unpurchasedNamedCount: namedItems.length - purchasedNamed.length,
    totalAmount,
    purchasedAmount,
    remainingAmount: Math.max(0, totalAmount - purchasedAmount),
    perPersonAmount: Math.round(totalAmount / safeMembers),
    buyerSummaries,
  };
}

export function buildZaloSummaryText(
  trip: PicnicTrip,
  items: PicnicItem[],
  summary: PicnicSummary
): string {
  const lines: string[] = [
    `🏕️ ${trip.title}`,
    `📋 ${trip.subtitle}`,
    `✨ ${trip.motto}`,
    "",
  ];

  const activeItems = items.filter(
    (item) => item.name.trim() || item.quantity.trim() || item.amount > 0
  );

  if (activeItems.length === 0) {
    lines.push("(Chưa có mặt hàng nào trong danh sách)");
  } else {
    for (const item of activeItems) {
      const check = item.isPurchased ? "✅" : "⬜";
      const qty = item.quantity.trim() ? ` (${item.quantity.trim()})` : "";
      const price = item.amount > 0 ? ` — ${formatVnd(item.amount)}` : "";
      const buyer = item.buyer.trim() ? ` [${item.buyer.trim()}]` : "";
      lines.push(
        `${check} ${item.sortOrder}. ${item.name.trim() || "(Chưa đặt tên)"}${qty}${price}${buyer}`
      );
    }
  }

  lines.push("");
  lines.push(`📊 Tiến độ: ${summary.purchasedCount}/${summary.namedCount} món đã mua`);
  lines.push(`💰 Tổng tiền: ${formatVnd(summary.totalAmount)}`);
  if (summary.purchasedAmount > 0 && summary.remainingAmount > 0) {
    lines.push(
      `   • Đã chi: ${formatVnd(summary.purchasedAmount)} | Chưa mua: ${formatVnd(summary.remainingAmount)}`
    );
  }
  lines.push(
    `👥 Chia đều (${trip.memberCount} người): ${formatVnd(summary.perPersonAmount)} / người`
  );

  if (summary.buyerSummaries.length > 0) {
    lines.push("");
    lines.push("🧾 Tổng chi theo người mua:");
    for (const b of summary.buyerSummaries) {
      lines.push(`   • ${b.buyer}: ${formatVnd(b.totalPaid)} (${b.itemCount} món)`);
    }
  }

  return lines.join("\n");
}

