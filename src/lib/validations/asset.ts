import { z } from "zod";

// Must stay in sync with the CHECK constraints in supabase/schema.sql
export const ASSET_CATEGORIES = [
  "IT Equipment",
  "Furniture",
  "Tools & Machinery",
  "Vehicles",
  "Appliances",
  "Audio/Visual",
  "Office Supplies",
  "Other",
] as const;

export const ASSET_CONDITIONS = ["New", "Good", "Fair", "Poor", "Retired"] as const;

export const ASSET_STATUSES = ["Available", "Assigned", "Maintenance", "Lost"] as const;

export const USER_ROLES = ["admin", "auditor"] as const;

const optionalText = z.string().trim().max(255).optional().or(z.literal(""));

export const assetFormSchema = z.object({
  asset_tag: optionalText, // blank => DB trigger assigns AST-0001...
  name: z.string().trim().min(1, "Name is required").max(255),
  category: z.enum(ASSET_CATEGORIES),
  brand: optionalText,
  model: optionalText,
  serial_number: optionalText,
  barcode: optionalText,
  condition: z.enum(ASSET_CONDITIONS),
  status: z.enum(ASSET_STATUSES),
  location: z.string().trim().min(1, "Location is required").max(255),
  assigned_to: optionalText,
  purchase_price: z.number().nonnegative().max(9_999_999_999.99).nullable().optional(),
  purchase_date: z.iso.date().nullable().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type AssetFormValues = z.infer<typeof assetFormSchema>;

// A photo can't show an asset is "Retired", so the AI picks from the physical conditions only
export const AI_CONDITIONS = ["New", "Good", "Fair", "Poor"] as const;

export const AI_VERIFIABLE_FIELDS = [
  "name",
  "category",
  "brand",
  "model",
  "serial_number",
  "barcode",
  "asset_tag",
  "condition",
] as const;

const confidence = z.number().int().min(0).max(100);

// Shape Gemini must return for one item (+ optional label photo). Also used as its response JSON schema.
export const aiExtractionSchema = z.object({
  name: z.string().min(1),
  category: z.enum(ASSET_CATEGORIES),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  serial_number: z.string().nullable(),
  barcode: z.string().nullable(),
  asset_tag: z.string().nullable(),
  condition: z.enum(AI_CONDITIONS),
  notes: z.string(),
  confidence,
  fields_to_verify: z.array(z.enum(AI_VERIFIABLE_FIELDS)),
});

export const batchAiExtractionSchema = z.object({
  items: z.array(
    z.object({
      name: z.string().min(1),
      category: z.enum(ASSET_CATEGORIES),
      brand: z.string().nullable(),
      condition: z.enum(AI_CONDITIONS),
      notes: z.string(),
      confidence,
    }),
  ),
});
