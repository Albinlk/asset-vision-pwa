"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Option = { value: string; label: string };

export const toOptions = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: value }));

/** Single-value string select used by filters, forms and tables. */
export function EnumSelect({
  value,
  onChange,
  options,
  label,
  id,
  className,
  invalid,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  label: string;
  id?: string;
  className?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <Select items={options} value={value} disabled={disabled} onValueChange={(next) => next != null && onChange(next)}>
      <SelectTrigger id={id} aria-label={label} aria-invalid={invalid || undefined} className={cn("w-full", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
