import type { Asset } from "@/types/asset";
import type { AssetFormValues } from "@/lib/validations/asset";

type AssetRow = Partial<Pick<Asset, keyof AssetFormValues>>;

const blankToNull = (value: string | undefined | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Validated form values -> DB columns. Blank text becomes null; financial fields only for admins. */
export function formValuesToRow(values: AssetFormValues, { includeFinancial }: { includeFinancial: boolean }): AssetRow {
  const row: AssetRow = {
    name: values.name.trim(),
    category: values.category,
    brand: blankToNull(values.brand),
    model: blankToNull(values.model),
    serial_number: blankToNull(values.serial_number),
    barcode: blankToNull(values.barcode),
    condition: values.condition,
    status: values.status,
    location: values.location.trim(),
    assigned_to: blankToNull(values.assigned_to),
    notes: blankToNull(values.notes),
  };
  // Blank tag: on insert the DB trigger assigns AST-xxxx; on update the existing tag is kept.
  const tag = blankToNull(values.asset_tag);
  if (tag) row.asset_tag = tag;
  if (includeFinancial) {
    row.purchase_price = values.purchase_price ?? null;
    row.purchase_date = blankToNull(values.purchase_date);
  }
  return row;
}

/** DB asset -> form defaults (null -> ""). */
export function assetToFormValues(asset?: Partial<Asset>): AssetFormValues {
  return {
    asset_tag: asset?.asset_tag ?? "",
    name: asset?.name ?? "",
    category: asset?.category ?? "Other",
    brand: asset?.brand ?? "",
    model: asset?.model ?? "",
    serial_number: asset?.serial_number ?? "",
    barcode: asset?.barcode ?? "",
    condition: asset?.condition ?? "Good",
    status: asset?.status ?? "Available",
    location: asset?.location ?? "",
    assigned_to: asset?.assigned_to ?? "",
    purchase_price: asset?.purchase_price ?? null,
    purchase_date: asset?.purchase_date ?? "",
    notes: asset?.notes ?? "",
  };
}
