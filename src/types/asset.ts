import type { z } from "zod";
import type {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  ASSET_STATUSES,
  USER_ROLES,
  aiExtractionSchema,
  batchAiExtractionSchema,
} from "@/lib/validations/asset";

export type UserRole = (typeof USER_ROLES)[number];
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
}

export interface Asset {
  id: string;
  asset_tag: string;
  name: string;
  category: AssetCategory;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  barcode: string | null;
  condition: AssetCondition;
  status: AssetStatus;
  location: string;
  assigned_to: string | null;
  purchase_price: number | null;
  purchase_date: string | null;
  image_url: string | null;
  label_image_url: string | null;
  ai_metadata: AIExtractionResult | Record<string, unknown> | null;
  last_audited_at: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type AssetLogAction = "CREATED" | "UPDATED" | "ASSIGNED" | "AUDITED" | "STATUS_CHANGE";

export interface AssetLog {
  id: string;
  asset_id: string;
  action_type: AssetLogAction;
  summary: string;
  metadata: Record<string, unknown> | null;
  performed_by: string | null;
  created_at: string;
}

export type AIExtractionResult = z.infer<typeof aiExtractionSchema>;
export type BatchAIExtractionItem = z.infer<typeof batchAiExtractionSchema>["items"][number];

export interface Loan {
  id: string;
  asset_id: string;
  borrower: string;
  due_on: string | null;
  checked_out_at: string;
  checked_out_by: string | null;
  returned_at: string | null;
  returned_by: string | null;
  return_condition: AssetCondition | null;
  capture_image_url: string | null;
  detection: Record<string, unknown> | null;
  notes: string | null;
  borrower_id: string | null;
  borrower_source: BorrowerSource | null;
  face_similarity: number | null;
}

/** How the borrower was identified at the kiosk. */
export type BorrowerSource = "face" | "list" | "typed";

/** Someone who can borrow at the kiosk (no login needed). Face templates live in face_templates and can't be read back. */
export interface Borrower {
  id: string;
  full_name: string;
  member_id: string | null;
  email: string | null;
  active: boolean;
  face_consent_at: string | null;
  face_consent_by: string | null;
  face_consent_version: string | null;
  created_at: string;
}
