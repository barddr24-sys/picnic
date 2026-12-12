import { z } from "zod";

export const updateTripSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  subtitle: z.string().trim().min(1).max(200).optional(),
  motto: z.string().trim().min(1).max(240).optional(),
  tripDate: z.string().trim().min(1).max(40).optional(),
  memberCount: z.number().int().min(1).max(200).optional(),
});

export const createItemSchema = z.object({
  name: z.string().max(160).default(""),
  quantity: z.string().max(80).default(""),
  amount: z.number().int().min(0).max(1_000_000_000).default(0),
  isPurchased: z.boolean().default(false),
  buyer: z.string().max(80).default(""),
  note: z.string().max(240).default(""),
});

export const updateItemSchema = z.object({
  name: z.string().max(160).optional(),
  quantity: z.string().max(80).optional(),
  amount: z.number().int().min(0).max(1_000_000_000).optional(),
  isPurchased: z.boolean().optional(),
  buyer: z.string().max(80).optional(),
  note: z.string().max(240).optional(),
});

