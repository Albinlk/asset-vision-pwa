"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Sparkles } from "lucide-react";
import { Controller, useForm, type UseFormReturn } from "react-hook-form";
import type { z } from "zod";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { assetToFormValues } from "@/lib/assets/form";
import { cn } from "@/lib/utils";
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  ASSET_STATUSES,
  assetFormSchema,
  type AssetFormValues,
} from "@/lib/validations/asset";
import type { AIExtractionResult, Asset } from "@/types/asset";

export type AssetForm = UseFormReturn<z.input<typeof assetFormSchema>, unknown, AssetFormValues>;
export type FieldName = keyof AssetFormValues;

/** Both shells validate against the same shared Zod schema. */
export function useAssetForm(asset?: Partial<Asset>): AssetForm {
  return useForm({ resolver: zodResolver(assetFormSchema), defaultValues: assetToFormValues(asset) });
}

function Field({
  form,
  name,
  label,
  aiFields,
  verifyFields,
  className,
  children,
}: {
  form: AssetForm;
  name: FieldName;
  label: string;
  aiFields?: ReadonlySet<string>;
  verifyFields?: ReadonlySet<string>;
  className?: string;
  children: React.ReactNode;
}) {
  const error = form.formState.errors[name]?.message;
  const fromAi = aiFields?.has(name);
  const verify = verifyFields?.has(name);
  return (
    <div
      className={cn(
        "grid gap-1.5 rounded-lg",
        verify && "p-1.5 ring-2 ring-amber-400 bg-amber-50/60 dark:bg-amber-950/30",
        className,
      )}
    >
      <Label htmlFor={name} className="flex items-center gap-1">
        {label}
        {fromAi && (
          <Sparkles className="size-3.5 text-violet-600" aria-label="Filled by AI" />
        )}
        {verify && <span className="text-xs font-normal text-amber-700 dark:text-amber-400">Check this</span>}
      </Label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {String(error)}
        </p>
      )}
    </div>
  );
}

/** Field grid shared by the Add dialog and the Edit sheet. Financial inputs only render for admins. */
export function AssetFormFields({
  form,
  isAdmin,
  aiFields,
  verifyFields,
}: {
  form: AssetForm;
  isAdmin: boolean;
  aiFields?: ReadonlySet<string>;
  verifyFields?: ReadonlySet<string>;
}) {
  const { register, control, formState } = form;
  const marks = { form, aiFields, verifyFields };
  const text = (name: FieldName) => ({ id: name, "aria-invalid": Boolean(formState.errors[name]) || undefined, ...register(name) });

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field {...marks} name="name" label="Name *" className="sm:col-span-2">
        <Input {...text("name")} placeholder="e.g. Lenovo ThinkPad X1 Carbon Gen 11" />
      </Field>
      <Field {...marks} name="category" label="Category *">
        <Controller
          control={control}
          name="category"
          render={({ field }) => (
            <EnumSelect id="category" label="Category" value={field.value} onChange={field.onChange} options={toOptions(ASSET_CATEGORIES)} />
          )}
        />
      </Field>
      <Field {...marks} name="asset_tag" label="Asset tag">
        <Input {...text("asset_tag")} placeholder="Blank = auto (AST-0001)" />
      </Field>
      <Field {...marks} name="brand" label="Brand">
        <Input {...text("brand")} />
      </Field>
      <Field {...marks} name="model" label="Model">
        <Input {...text("model")} />
      </Field>
      <Field {...marks} name="serial_number" label="Serial number">
        <Input {...text("serial_number")} className="font-mono" />
      </Field>
      <Field {...marks} name="barcode" label="Barcode">
        <Input {...text("barcode")} className="font-mono" />
      </Field>
      <Field {...marks} name="condition" label="Condition *">
        <Controller
          control={control}
          name="condition"
          render={({ field }) => (
            <EnumSelect id="condition" label="Condition" value={field.value} onChange={field.onChange} options={toOptions(ASSET_CONDITIONS)} />
          )}
        />
      </Field>
      <Field {...marks} name="status" label="Status *">
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <EnumSelect id="status" label="Status" value={field.value} onChange={field.onChange} options={toOptions(ASSET_STATUSES)} />
          )}
        />
      </Field>
      <Field {...marks} name="location" label="Location *">
        <Input {...text("location")} placeholder="e.g. HQ · Level 3" />
      </Field>
      <Field {...marks} name="assigned_to" label="Assigned to">
        <Input {...text("assigned_to")} />
      </Field>
      {isAdmin && (
        <>
          <Field {...marks} name="purchase_price" label="Purchase price">
            <Input
              id="purchase_price"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              aria-invalid={Boolean(formState.errors.purchase_price) || undefined}
              {...register("purchase_price", { setValueAs: (value) => (value === "" || value == null ? null : Number(value)) })}
            />
          </Field>
          <Field {...marks} name="purchase_date" label="Purchase date">
            <Input {...text("purchase_date")} type="date" />
          </Field>
        </>
      )}
      <Field {...marks} name="notes" label="Notes" className="sm:col-span-2">
        <Textarea id="notes" rows={3} {...register("notes")} />
      </Field>
    </div>
  );
}

// AI keys that map straight onto form fields (AI "notes" fills the Notes field).
const AI_TO_FORM: FieldName[] = ["name", "category", "brand", "model", "serial_number", "barcode", "asset_tag", "condition", "notes"];

/** Pre-fills the form from an AI result (skipping nulls so manual/query values survive). Returns the filled field names. */
export function applyAiResult(form: AssetForm, result: AIExtractionResult): Set<string> {
  const filled = new Set<string>();
  for (const key of AI_TO_FORM) {
    const value = result[key as keyof AIExtractionResult];
    if (value == null || value === "") continue;
    form.setValue(key, value as never, { shouldDirty: true, shouldValidate: true });
    filled.add(key);
  }
  return filled;
}
