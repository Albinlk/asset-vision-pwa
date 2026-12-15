"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CountDatum } from "@/lib/assets/stats";

// Single-series magnitude bars: one hue (series slot 1), no legend, value labels at bar ends, recessive axes.
const SERIES_1 = "#257de0";
const TEXT_SECONDARY = "#666666";
const GRID = "#e5e5e5";

export function CountBarChart({
  data,
  label,
  formatValue = (value) => value.toLocaleString(),
}: {
  data: CountDatum[];
  label: string;
  formatValue?: (value: number) => string;
}) {
  if (data.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">No assets yet</p>;

  return (
    <div style={{ height: Math.max(120, data.length * 36 + 24) }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis
            type="category"
            dataKey="name"
            width={128}
            tickLine={false}
            axisLine={false}
            tick={{ fill: TEXT_SECONDARY, fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: "rgba(0,0,0,0.04)" }}
            formatter={(value) => [formatValue(Number(value)), label]}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Bar dataKey="value" fill={SERIES_1} radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
            <LabelList
              dataKey="value"
              position="right"
              fill="#191919"
              fontSize={12}
              formatter={(value) => formatValue(Number(value))}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
