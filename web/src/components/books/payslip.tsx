"use client";
import type { Employee, Payslip } from "@/lib/books";
import { useStore } from "../store";
import { Button } from "../ui";
import { fmtMonth, num } from "./bits";

const Row = ({ l, n, bold }: { l: string; n: number; bold?: boolean }) => (
  <div className={`flex justify-between gap-4 py-0.5 ${bold ? "mt-1 border-t border-black pt-1 font-bold" : ""}`}><dt>{l}</dt><dd className="tnum">{num(n)}</dd></div>
);

/** Replaces the screen while open; black on white on paper and on screen, two to an A4 page. */
export function Payslips({ slips, people, onBack }: { slips: Payslip[]; people: Map<string, Employee>; onBack: () => void }) {
  const b = useStore().business;
  return (
    <>
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => window.print()}>Print</Button><Button autoFocus onClick={onBack}>Back to payroll</Button>
      </div>
      <div className="space-y-4">
        {slips.map((s) => {
          const e = people.get(s.employeeId);
          const who = [e?.job, e?.tin && `TIN ${e.tin}`, e?.nssfNo && `NSSF ${e.nssfNo}`].filter(Boolean).join(" · ");
          return (
            <article key={s.employeeId} aria-label={`Payslip, ${s.name}`} className="mx-auto max-w-2xl break-inside-avoid rounded-lg border border-black bg-white p-5 text-sm text-black">
              <header className="mb-3 flex flex-wrap justify-between gap-x-6 gap-y-2 border-b border-black pb-3">
                <div><p className="text-base font-bold">{b?.name}</p>{b?.address && <p>{b.address}</p>}{b?.tin && <p>TIN {b.tin}</p>}</div>
                <div className="sm:text-right"><p className="font-bold">Payslip</p><p>{fmtMonth(s.month)}</p></div>
              </header>
              <div className="mb-3"><p className="font-bold">{s.name}</p>{who && <p>{who}</p>}{e?.payTo && <p>Paid to {e.payTo}</p>}</div>
              <dl>
                <Row l="Salary" n={s.salary} />
                {s.unpaidDays > 0 && <Row l={`Less ${s.unpaidDays} unpaid ${s.unpaidDays === 1 ? "day" : "days"}`} n={-s.cut} />}
                {s.bonus > 0 && <Row l="Bonus" n={s.bonus} />}
                <Row l="Gross pay" n={s.gross} bold />
                {s.nssfEmployee > 0 && <Row l="NSSF, your share" n={-s.nssfEmployee} />}
                {s.paye > 0 && <Row l="PAYE" n={-s.paye} />}
                {s.advance > 0 && <Row l="Advance recovered" n={-s.advance} />}
                <Row l="Take-home pay (TZS)" n={s.net} bold />
              </dl>
              {s.nssfEmployer + s.wcf + s.sdl > 0 && (
                <p className="mt-3 text-xs">Paid by the employer on top: {[["NSSF", s.nssfEmployer], ["WCF", s.wcf], ["SDL", s.sdl]].filter(([, n]) => Number(n) > 0).map(([l, n]) => `${l} ${num(Number(n))}`).join(" · ")}</p>
              )}
              <div className="mt-8 grid grid-cols-2 gap-8 text-xs"><p className="border-t border-black pt-1">Received by</p><p className="border-t border-black pt-1">Date</p></div>
            </article>
          );
        })}
      </div>
    </>
  );
}
