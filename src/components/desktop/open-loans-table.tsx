import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OpenLoan } from "@/lib/data/loans";

const dateTime = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short" });

export function OpenLoansTable({ loans }: { loans: OpenLoan[] }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-medium">On loan now ({loans.length})</h2>
      {loans.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is out on loan.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead>Borrower</TableHead>
              <TableHead>Borrowed</TableHead>
              <TableHead>Due</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loans.map((loan) => (
              <TableRow key={loan.id}>
                <TableCell>
                  <span className="font-mono text-xs">{loan.asset?.asset_tag ?? "?"}</span> {loan.asset?.name}
                </TableCell>
                <TableCell>{loan.borrower}</TableCell>
                <TableCell>{dateTime.format(new Date(loan.checked_out_at))}</TableCell>
                <TableCell>
                  {loan.due_on ?? "-"}
                  {loan.due_on && loan.due_on < today && (
                    <Badge variant="destructive" className="ml-2">
                      Overdue
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
