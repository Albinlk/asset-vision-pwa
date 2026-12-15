import { AlertTriangle, Boxes, CalendarClock, UserCheck, Wallet } from "lucide-react";
import { CountBarChart } from "@/components/desktop/count-bar-chart";
import { LiveActivityFeed } from "@/components/desktop/live-activity-feed";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { computeDashboardStats } from "@/lib/assets/stats";
import { listAssets, listRecentActivity } from "@/lib/data/assets";
import { formatCurrency } from "@/lib/format";

function Kpi({ label, value, hint, icon: Icon }: { label: string; value: string; hint: string; icon: typeof Boxes }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          <Icon className="size-4" aria-hidden />
          {label}
        </CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardHeader>
    </Card>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default async function OverviewPage() {
  const [{ assets, isAdmin }, activity] = await Promise.all([listAssets(), listRecentActivity(20)]);
  // Valuation is computed server-side and only for admins; auditors' assets arrive with prices redacted anyway.
  const stats = computeDashboardStats(assets, { includeFinancial: isAdmin });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Total assets" value={stats.total.toLocaleString()} hint="In the register" icon={Boxes} />
        <Kpi label="Assigned utilization" value={`${stats.assignedPct}%`} hint="Status: Assigned" icon={UserCheck} />
        <Kpi label="Maintenance alerts" value={stats.maintenance.toLocaleString()} hint="Status: Maintenance" icon={AlertTriangle} />
        <Kpi
          label="Unaudited > 90 days"
          value={stats.unaudited90.toLocaleString()}
          hint="Excludes lost assets"
          icon={CalendarClock}
        />
        {isAdmin && stats.totalValuation != null && (
          <Kpi
            label="Total portfolio valuation"
            value={formatCurrency(stats.totalValuation)}
            hint="Sum of purchase prices"
            icon={Wallet}
          />
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Assets by category">
            <CountBarChart data={stats.byCategory} label="Assets" />
          </ChartCard>
          <ChartCard title="Condition breakdown">
            <CountBarChart data={stats.byCondition} label="Assets" />
          </ChartCard>
          <ChartCard title="Status distribution">
            <CountBarChart data={stats.byStatus} label="Assets" />
          </ChartCard>
          {isAdmin && stats.valuationByCategory && (
            <ChartCard title="Valuation by category">
              <CountBarChart data={stats.valuationByCategory} label="Valuation" formatValue={formatCurrency} />
            </ChartCard>
          )}
        </div>
        <LiveActivityFeed initial={activity} />
      </div>
    </div>
  );
}
