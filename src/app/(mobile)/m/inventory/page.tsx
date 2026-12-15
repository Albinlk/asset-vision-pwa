import { MobileInventory } from "@/components/mobile/mobile-inventory";
import { listAssets } from "@/lib/data/assets";

export default async function MobileInventoryPage() {
  // Auditors receive assets with purchase price/date already stripped (see redactFinancials).
  const { assets } = await listAssets();
  return <MobileInventory assets={assets} />;
}
