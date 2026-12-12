import { MongoClient, type Collection, type Db } from "mongodb";
import { DEFAULT_PDF_ITEMS, DEFAULT_TRIP_SEED } from "./seed-data";
import {
  computePicnicSummary,
  type PicnicItem,
  type PicnicStateResponse,
  type PicnicTrip,
} from "./types";

const DEFAULT_TRIP_ID = 1;
const ITEM_COUNTER_ID = "picnic_item_id";

interface TripDoc {
  _id: number;
  title: string;
  subtitle: string;
  motto: string;
  tripDate: string;
  memberCount: number;
  updatedAt: string;
}

interface ItemDoc {
  _id: number;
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

interface CounterDoc {
  _id: string;
  seq: number;
}

const globalForMongo = globalThis as unknown as {
  __picnicMongoClientPromise?: Promise<MongoClient>;
  __picnicMongoInitPromise?: Promise<void>;
};

function nowIso(): string {
  return new Date().toISOString();
}

function getMongoUri(): string {
  const uri = "mongodb+srv://test1:test1@cluster0.jup3zmp.mongodb.net/?retryWrites=true&w=majority&appName=PicnicApp";
  if (!uri) {
    throw new Error(
      "Thiếu biến môi trường MONGODB_URI. Hãy cấu hình MONGODB_URI trong .env.local hoặc Vercel Environment Variables."
    );
  }
  return uri;
}

function getDbName(): string {
  return process.env.MONGODB_DB_NAME?.trim() || "picnic_16_12";
}

async function getClient(): Promise<MongoClient> {
  if (!globalForMongo.__picnicMongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    });
    globalForMongo.__picnicMongoClientPromise = client.connect().catch((err) => {
      globalForMongo.__picnicMongoClientPromise = undefined;
      throw err;
    });
  }
  return globalForMongo.__picnicMongoClientPromise;
}

async function getCollections(): Promise<{
  db: Db;
  trips: Collection<TripDoc>;
  items: Collection<ItemDoc>;
  counters: Collection<CounterDoc>;
}> {
  const client = await getClient();
  const db = client.db(getDbName());
  const trips = db.collection<TripDoc>("trips");
  const items = db.collection<ItemDoc>("picnic_items");
  const counters = db.collection<CounterDoc>("counters");

  if (!globalForMongo.__picnicMongoInitPromise) {
    globalForMongo.__picnicMongoInitPromise = ensureInitialized(
      trips,
      items,
      counters
    ).catch((err) => {
      globalForMongo.__picnicMongoInitPromise = undefined;
      throw err;
    });
  }
  await globalForMongo.__picnicMongoInitPromise;

  return { db, trips, items, counters };
}

async function ensureInitialized(
  trips: Collection<TripDoc>,
  items: Collection<ItemDoc>,
  counters: Collection<CounterDoc>
): Promise<void> {
  await items.createIndex({ tripId: 1, sortOrder: 1 });

  const now = nowIso();
  const upsertRes = await trips.updateOne(
    { _id: DEFAULT_TRIP_ID },
    {
      $setOnInsert: {
        _id: DEFAULT_TRIP_ID,
        title: DEFAULT_TRIP_SEED.title,
        subtitle: DEFAULT_TRIP_SEED.subtitle,
        motto: DEFAULT_TRIP_SEED.motto,
        tripDate: DEFAULT_TRIP_SEED.tripDate,
        memberCount: DEFAULT_TRIP_SEED.memberCount,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  if (upsertRes.upsertedCount > 0) {
    const existingCount = await items.countDocuments({ tripId: DEFAULT_TRIP_ID });
    if (existingCount === 0) {
      const docs: ItemDoc[] = DEFAULT_PDF_ITEMS.map((name, idx) => ({
        _id: idx + 1,
        tripId: DEFAULT_TRIP_ID,
        sortOrder: idx + 1,
        name,
        quantity: "",
        amount: 0,
        isPurchased: false,
        buyer: "",
        note: "",
        createdAt: now,
        updatedAt: now,
      }));
      await items.insertMany(docs, { ordered: false }).catch((err) => {
        // Ignore duplicate key error in case of concurrent cold-start race
        if (err?.code !== 11000) throw err;
      });
    }
  }

  // Ensure counter exists and is at least >= max existing item _id
  const latestItem = await items
    .find({ tripId: DEFAULT_TRIP_ID }, { projection: { _id: 1 } })
    .sort({ _id: -1 })
    .limit(1)
    .toArray();
  const minSeq = Math.max(DEFAULT_PDF_ITEMS.length, latestItem[0]?._id ?? 0);

  await counters.updateOne(
    { _id: ITEM_COUNTER_ID },
    { $max: { seq: minSeq } },
    { upsert: true }
  );
}

async function getNextItemId(counters: Collection<CounterDoc>): Promise<number> {
  const updated = await counters.findOneAndUpdate(
    { _id: ITEM_COUNTER_ID },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  return updated?.seq ?? Date.now();
}

function mapTrip(doc: TripDoc): PicnicTrip {
  return {
    id: doc._id,
    title: doc.title,
    subtitle: doc.subtitle,
    motto: doc.motto,
    tripDate: doc.tripDate,
    memberCount: doc.memberCount,
    updatedAt: doc.updatedAt,
  };
}

function mapItem(doc: ItemDoc): PicnicItem {
  return {
    id: doc._id,
    tripId: doc.tripId,
    sortOrder: doc.sortOrder,
    name: doc.name,
    quantity: doc.quantity,
    amount: doc.amount,
    isPurchased: Boolean(doc.isPurchased),
    buyer: doc.buyer,
    note: doc.note,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function getPicnicState(): Promise<PicnicStateResponse> {
  const { trips, items } = await getCollections();

  const tripDoc = await trips.findOne({ _id: DEFAULT_TRIP_ID });
  if (!tripDoc) {
    throw new Error("Không tìm thấy dữ liệu chuyến picnic trong MongoDB.");
  }

  const itemDocs = await items
    .find({ tripId: DEFAULT_TRIP_ID })
    .sort({ sortOrder: 1, _id: 1 })
    .toArray();

  const trip = mapTrip(tripDoc);
  const mappedItems = itemDocs.map(mapItem);
  const summary = computePicnicSummary(mappedItems, trip.memberCount);
  return { trip, items: mappedItems, summary };
}

export async function updateTrip(patch: {
  title?: string;
  subtitle?: string;
  motto?: string;
  tripDate?: string;
  memberCount?: number;
}): Promise<PicnicStateResponse> {
  const { trips } = await getCollections();
  const updateFields: Partial<TripDoc> = { updatedAt: nowIso() };

  if (patch.title !== undefined) updateFields.title = patch.title;
  if (patch.subtitle !== undefined) updateFields.subtitle = patch.subtitle;
  if (patch.motto !== undefined) updateFields.motto = patch.motto;
  if (patch.tripDate !== undefined) updateFields.tripDate = patch.tripDate;
  if (patch.memberCount !== undefined) updateFields.memberCount = patch.memberCount;

  await trips.updateOne({ _id: DEFAULT_TRIP_ID }, { $set: updateFields });
  return getPicnicState();
}

export async function createItem(input: {
  name: string;
  quantity: string;
  amount: number;
  isPurchased: boolean;
  buyer: string;
  note: string;
}): Promise<{ item: PicnicItem; state: PicnicStateResponse }> {
  const { items, counters } = await getCollections();

  const highest = await items
    .find({ tripId: DEFAULT_TRIP_ID }, { projection: { sortOrder: 1 } })
    .sort({ sortOrder: -1 })
    .limit(1)
    .toArray();

  const nextOrder = (highest[0]?.sortOrder ?? 0) + 1;
  const nextId = await getNextItemId(counters);
  const now = nowIso();

  const newDoc: ItemDoc = {
    _id: nextId,
    tripId: DEFAULT_TRIP_ID,
    sortOrder: nextOrder,
    name: input.name,
    quantity: input.quantity,
    amount: input.amount,
    isPurchased: input.isPurchased,
    buyer: input.buyer,
    note: input.note,
    createdAt: now,
    updatedAt: now,
  };

  await items.insertOne(newDoc);
  const state = await getPicnicState();
  return { item: mapItem(newDoc), state };
}

export async function updateItem(
  id: number,
  patch: {
    name?: string;
    quantity?: string;
    amount?: number;
    isPurchased?: boolean;
    buyer?: string;
    note?: string;
  }
): Promise<{ item: PicnicItem; state: PicnicStateResponse } | null> {
  const { items } = await getCollections();

  const updateFields: Partial<ItemDoc> = { updatedAt: nowIso() };
  if (patch.name !== undefined) updateFields.name = patch.name;
  if (patch.quantity !== undefined) updateFields.quantity = patch.quantity;
  if (patch.amount !== undefined) updateFields.amount = patch.amount;
  if (patch.isPurchased !== undefined) updateFields.isPurchased = patch.isPurchased;
  if (patch.buyer !== undefined) updateFields.buyer = patch.buyer;
  if (patch.note !== undefined) updateFields.note = patch.note;

  const updated = await items.findOneAndUpdate(
    { _id: id, tripId: DEFAULT_TRIP_ID },
    { $set: updateFields },
    { returnDocument: "after" }
  );

  if (!updated) {
    return null;
  }

  const state = await getPicnicState();
  return { item: mapItem(updated), state };
}

export async function deleteItem(id: number): Promise<PicnicStateResponse | null> {
  const { items } = await getCollections();

  const deleted = await items.deleteOne({ _id: id, tripId: DEFAULT_TRIP_ID });
  if (deleted.deletedCount === 0) {
    return null;
  }

  const remaining = await items
    .find({ tripId: DEFAULT_TRIP_ID }, { projection: { _id: 1 } })
    .sort({ sortOrder: 1, _id: 1 })
    .toArray();

  if (remaining.length > 0) {
    await items.bulkWrite(
      remaining.map((row, index) => ({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { sortOrder: index + 1 } },
        },
      }))
    );
  }

  return getPicnicState();
}

export async function resetPicnicToPdfDefault(): Promise<PicnicStateResponse> {
  const { trips, items, counters } = await getCollections();
  const now = nowIso();

  await trips.updateOne(
    { _id: DEFAULT_TRIP_ID },
    {
      $set: {
        title: DEFAULT_TRIP_SEED.title,
        subtitle: DEFAULT_TRIP_SEED.subtitle,
        motto: DEFAULT_TRIP_SEED.motto,
        tripDate: DEFAULT_TRIP_SEED.tripDate,
        memberCount: DEFAULT_TRIP_SEED.memberCount,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  await items.deleteMany({ tripId: DEFAULT_TRIP_ID });

  const docs: ItemDoc[] = DEFAULT_PDF_ITEMS.map((name, idx) => ({
    _id: idx + 1,
    tripId: DEFAULT_TRIP_ID,
    sortOrder: idx + 1,
    name,
    quantity: "",
    amount: 0,
    isPurchased: false,
    buyer: "",
    note: "",
    createdAt: now,
    updatedAt: now,
  }));

  await items.insertMany(docs);
  await counters.updateOne(
    { _id: ITEM_COUNTER_ID },
    { $set: { seq: DEFAULT_PDF_ITEMS.length } },
    { upsert: true }
  );

  return getPicnicState();
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportPicnicCsv(): Promise<string> {
  const { trip, items, summary } = await getPicnicState();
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
    [
      "",
      "TỔNG TIỀN",
      `${summary.purchasedCount}/${summary.namedCount} món`,
      summary.totalAmount,
      "",
      `${trip.memberCount} người`,
      `Mỗi người: ${summary.perPersonAmount}`,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  // UTF-8 BOM so Microsoft Excel renders Vietnamese diacritics accurately
  return `\uFEFF${rows.join("\r\n")}`;
}
