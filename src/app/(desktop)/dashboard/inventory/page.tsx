import { InventoryManager } from "@/components/desktop/inventory-manager";
import { listAssets } from "@/lib/data/assets";

export default async function InventoryPage() {
  // Auditors receive assets with purchase price/date already stripped (see redactFinancials).
  const { assets } = await listAssets();
  return <InventoryManager assets={assets} />;
}
