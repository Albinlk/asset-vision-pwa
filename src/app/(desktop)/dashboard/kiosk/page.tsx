import { BorrowKiosk } from "@/components/desktop/borrow-kiosk";
import { OpenLoansTable } from "@/components/desktop/open-loans-table";
import { listBorrowerOptions } from "@/lib/data/borrowers";
import { listOpenLoans } from "@/lib/data/loans";

export default async function KioskPage() {
  const [loans, borrowers] = await Promise.all([listOpenLoans(), listBorrowerOptions()]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Borrow &amp; return</h1>
        <p className="text-sm text-muted-foreground">Show an item to the camera to borrow or return it.</p>

      </div>
      <BorrowKiosk borrowers={borrowers} />
      <OpenLoansTable loans={loans} />
    </div>
  );
}
