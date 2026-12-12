import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_PDF_ITEMS, DEFAULT_TRIP_SEED } from "./seed-data";
import {
  computePicnicSummary,
  type PicnicItem,
  type PicnicStateResponse,
  type PicnicTrip,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "picnic.db");

const globalForDb = globalThis as unknown as {
  __picnicSqliteDb?: DatabaseSync;
};

interface TripRow {
  id: number;
  title: string;
  subtitle: string;
  motto: string;
  trip_date: string;
  member_count: number;
  updated_at: string;
}

interface ItemRow {
  id: number;
  trip_id: number;
  sort_order: number;
  name: string;
  quantity: string;
  amount: number;
  is_purchased: number;
  buyer: string;
  note: string;
  created_at: string;
  updated_at: string;
}

function mapTrip(row: TripRow): PicnicTrip {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    motto: row.motto,
    tripDate: row.trip_date,
    memberCount: row.member_count,
    updatedAt: row.updated_at,
  };
}

function mapItem(row: ItemRow): PicnicItem {
  return {
    id: row.id,
    tripId: row.trip_id,
    sortOrder: row.sort_order,
    name: row.name,
    quantity: row.quantity,
    amount: row.amount,
    isPurchased: row.is_purchased === 1,
    buyer: row.buyer,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function initDatabase(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      motto TEXT NOT NULL,
      trip_date TEXT NOT NULL DEFAULT '16/12',
      member_count INTEGER NOT NULL DEFAULT 4,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS picnic_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      quantity TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL DEFAULT 0,
      is_purchased INTEGER NOT NULL DEFAULT 0,
      buyer TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_picnic_items_trip_sort
      ON picnic_items(trip_id, sort_order);
  `);

  const tripCountRow = db
    .prepare("SELECT COUNT(*) as count FROM trips")
    .get() as { count: number };

  if (tripCountRow.count === 0) {
    seedDefaultTripAndItems(db);
  }
}

function seedDefaultTripAndItems(db: DatabaseSync): number {
  db.exec("BEGIN IMMEDIATE");
  try {
    const insertTrip = db.prepare(`
      INSERT INTO trips (title, subtitle, motto, trip_date, member_count)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = insertTrip.run(
      DEFAULT_TRIP_SEED.title,
      DEFAULT_TRIP_SEED.subtitle,
      DEFAULT_TRIP_SEED.motto,
      DEFAULT_TRIP_SEED.tripDate,
      DEFAULT_TRIP_SEED.memberCount
    );
    const tripId = Number(result.lastInsertRowid);

    const insertItem = db.prepare(`
      INSERT INTO picnic_items (trip_id, sort_order, name, quantity, amount, is_purchased, buyer, note)
      VALUES (?, ?, ?, '', 0, 0, '', '')
    `);

    DEFAULT_PDF_ITEMS.forEach((name, idx) => {
      insertItem.run(tripId, idx + 1, name);
    });

    db.exec("COMMIT");
    return tripId;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__picnicSqliteDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    initDatabase(db);
    globalForDb.__picnicSqliteDb = db;
  }
  return globalForDb.__picnicSqliteDb;
}

export function getActiveTrip(db: DatabaseSync): PicnicTrip {
  const row = db
    .prepare("SELECT * FROM trips ORDER BY id ASC LIMIT 1")
    .get() as TripRow | undefined;

  if (!row) {
    const tripId = seedDefaultTripAndItems(db);
    const seeded = db
      .prepare("SELECT * FROM trips WHERE id = ?")
      .get(tripId) as unknown as TripRow;
    return mapTrip(seeded);
  }

  return mapTrip(row);
}

export function getPicnicState(): PicnicStateResponse {
  const db = getDb();
  const trip = getActiveTrip(db);
  const rows = db
    .prepare(
      "SELECT * FROM picnic_items WHERE trip_id = ? ORDER BY sort_order ASC, id ASC"
    )
    .all(trip.id) as unknown as ItemRow[];

  const items = rows.map(mapItem);
  const summary = computePicnicSummary(items, trip.memberCount);
  return { trip, items, summary };
}

export function updateTrip(patch: {
  title?: string;
  subtitle?: string;
  motto?: string;
  tripDate?: string;
  memberCount?: number;
}): PicnicStateResponse {
  const db = getDb();
  const trip = getActiveTrip(db);

  const nextTitle = patch.title ?? trip.title;
  const nextSubtitle = patch.subtitle ?? trip.subtitle;
  const nextMotto = patch.motto ?? trip.motto;
  const nextTripDate = patch.tripDate ?? trip.tripDate;
  const nextMemberCount = patch.memberCount ?? trip.memberCount;

  db.prepare(`
    UPDATE trips
    SET title = ?,
        subtitle = ?,
        motto = ?,
        trip_date = ?,
        member_count = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    nextTitle,
    nextSubtitle,
    nextMotto,
    nextTripDate,
    nextMemberCount,
    trip.id
  );

  return getPicnicState();
}

export function createItem(input: {
  name: string;
  quantity: string;
  amount: number;
  isPurchased: boolean;
  buyer: string;
  note: string;
}): { item: PicnicItem; state: PicnicStateResponse } {
  const db = getDb();
  const trip = getActiveTrip(db);

  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare(
        "SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM picnic_items WHERE trip_id = ?"
      )
      .get(trip.id) as { maxOrder: number };

    const nextOrder = maxRow.maxOrder + 1;
    const res = db
      .prepare(`
        INSERT INTO picnic_items (trip_id, sort_order, name, quantity, amount, is_purchased, buyer, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        trip.id,
        nextOrder,
        input.name,
        input.quantity,
        input.amount,
        input.isPurchased ? 1 : 0,
        input.buyer,
        input.note
      );

    const created = db
      .prepare("SELECT * FROM picnic_items WHERE id = ?")
      .get(Number(res.lastInsertRowid)) as unknown as ItemRow;

    db.exec("COMMIT");
    return { item: mapItem(created), state: getPicnicState() };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function updateItem(
  id: number,
  patch: {
    name?: string;
    quantity?: string;
    amount?: number;
    isPurchased?: boolean;
    buyer?: string;
    note?: string;
  }
): { item: PicnicItem; state: PicnicStateResponse } | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM picnic_items WHERE id = ?")
    .get(id) as ItemRow | undefined;

  if (!existing) {
    return null;
  }

  db.prepare(`
    UPDATE picnic_items
    SET name = ?,
        quantity = ?,
        amount = ?,
        is_purchased = ?,
        buyer = ?,
        note = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name : existing.name,
    patch.quantity !== undefined ? patch.quantity : existing.quantity,
    patch.amount !== undefined ? patch.amount : existing.amount,
    patch.isPurchased !== undefined
      ? patch.isPurchased
        ? 1
        : 0
      : existing.is_purchased,
    patch.buyer !== undefined ? patch.buyer : existing.buyer,
    patch.note !== undefined ? patch.note : existing.note,
    id
  );

  const updated = db
    .prepare("SELECT * FROM picnic_items WHERE id = ?")
    .get(id) as unknown as ItemRow;

  return { item: mapItem(updated), state: getPicnicState() };
}

export function deleteItem(id: number): PicnicStateResponse | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT id, trip_id FROM picnic_items WHERE id = ?")
    .get(id) as { id: number; trip_id: number } | undefined;

  if (!existing) {
    return null;
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM picnic_items WHERE id = ?").run(id);

    const remaining = db
      .prepare(
        "SELECT id FROM picnic_items WHERE trip_id = ? ORDER BY sort_order ASC, id ASC"
      )
      .all(existing.trip_id) as unknown as { id: number }[];

    const updateOrder = db.prepare(
      "UPDATE picnic_items SET sort_order = ? WHERE id = ?"
    );
    remaining.forEach((row, index) => {
      updateOrder.run(index + 1, row.id);
    });

    db.exec("COMMIT");
    return getPicnicState();
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function resetPicnicToPdfDefault(): PicnicStateResponse {
  const db = getDb();
  const trip = getActiveTrip(db);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE trips
      SET title = ?,
          subtitle = ?,
          motto = ?,
          trip_date = ?,
          member_count = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      DEFAULT_TRIP_SEED.title,
      DEFAULT_TRIP_SEED.subtitle,
      DEFAULT_TRIP_SEED.motto,
      DEFAULT_TRIP_SEED.tripDate,
      DEFAULT_TRIP_SEED.memberCount,
      trip.id
    );

    db.prepare("DELETE FROM picnic_items WHERE trip_id = ?").run(trip.id);

    const insertItem = db.prepare(`
      INSERT INTO picnic_items (trip_id, sort_order, name, quantity, amount, is_purchased, buyer, note)
      VALUES (?, ?, ?, '', 0, 0, '', '')
    `);

    DEFAULT_PDF_ITEMS.forEach((name, idx) => {
      insertItem.run(trip.id, idx + 1, name);
    });

    db.exec("COMMIT");
    return getPicnicState();
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportPicnicCsv(): string {
  const { trip, items, summary } = getPicnicState();
  const rows: string[] = [
    ["STT", "Tên mặt hàng", "Số lượng", "Thành tiền (VNĐ)", "Đã mua", "Người mua", "Ghi chú"]
      .map(escapeCsvCell)
      .join(","),
  ];

  for (const item of items) {
    rows.push(
      [
        item.sortOrder,
        item.name,
        item.quantity,
        item.amount > 0 ? item.amount : "",
        item.isPurchased ? "Đã mua" : "Chưa mua",
        item.buyer,
        item.note,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  rows.push(
    ["", "TỔNG TIỀN", `${summary.purchasedCount}/${summary.namedCount} món`, summary.totalAmount, "", `${trip.memberCount} người`, `Mỗi người: ${summary.perPersonAmount}`]
      .map(escapeCsvCell)
      .join(",")
  );

  // UTF-8 BOM so Microsoft Excel renders Vietnamese diacritics accurately
  return `\uFEFF${rows.join("\r\n")}`;
}
