import { PrintStudio, type PrintableAsset } from "@/components/desktop/print-studio";
import { listAssets } from "@/lib/data/assets";

export default async function PrintQrPage() {
  const { assets } = await listAssets();
  // Send only what the studio needs to the browser.
  const printable: PrintableAsset[] = assets.map(
    ({ id, asset_tag, name, category, status, condition, location, brand, serial_number, barcode, assigned_to }) => ({
      id, asset_tag, name, category, status, condition, location, brand, serial_number, barcode, assigned_to,
    }),
  );

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">QR print studio</h1>
        <p className="text-sm text-muted-foreground">
          Each QR opens the mobile auditor on that asset. Print on A4 sticker paper (3 columns).
        </p>
      </div>
      <PrintStudio assets={printable} />
    </div>
  );
}
