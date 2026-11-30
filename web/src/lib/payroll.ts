// Mainland Tanzania statutory payroll. Every rate is here and nowhere else; check each July with the Finance Act (last checked Nov 2026).
export const STATUTORY = {
  nssfEmployeePercent: 10, nssfEmployerPercent: 10,
  wcfTenths: 5, sdlTenths: 35, sdlHeadcount: 10,                 // tenths of a percent; SDL once this many are employed
  /** Monthly PAYE: [from, rate %, tax already due at `from`], highest first. */
  payeBands: [[1_000_000, 30, 128_000], [760_000, 25, 68_000], [520_000, 20, 20_000], [270_000, 8, 0]] as const,
  vatThreshold: 200_000_000,                                     // 12-month turnover above which VAT registration is compulsory
};
/** round(a * b / c), half up, for non-negative integers (exact at any size). */
export const mulDiv = (a: number, b: number, c: number) => Number((BigInt(a) * BigInt(b) * BigInt(2) + BigInt(c)) / (BigInt(c) * BigInt(2)));

export function payeOn(taxable: number): number {
  for (const [from, rate, base] of STATUTORY.payeBands) if (taxable > from) return base + mulDiv(taxable - from, rate, 100);
  return 0;
}
export interface PayInput { salary: number; unpaidDays: number; daysInMonth: number; bonus?: number; advance?: number; paye: boolean; nssf: boolean; wcf: boolean; sdl: boolean }
export function payslip(p: PayInput) {
  const cut = p.unpaidDays >= p.daysInMonth ? p.salary : mulDiv(p.salary, p.unpaidDays, p.daysInMonth);
  const bonus = p.bonus ?? 0, gross = p.salary - cut + bonus;
  const nssfEmployee = p.nssf ? mulDiv(gross, STATUTORY.nssfEmployeePercent, 100) : 0;
  const taxable = gross - nssfEmployee;
  const paye = p.paye ? payeOn(taxable) : 0;
  const advance = p.advance ?? 0;
  return {
    salary: p.salary, unpaidDays: p.unpaidDays, cut, bonus, gross, nssfEmployee, taxable, paye, advance, net: taxable - paye - advance,
    nssfEmployer: p.nssf ? mulDiv(gross, STATUTORY.nssfEmployerPercent, 100) : 0,
    wcf: p.wcf ? mulDiv(gross, STATUTORY.wcfTenths, 1000) : 0, sdl: p.sdl ? mulDiv(gross, STATUTORY.sdlTenths, 1000) : 0,
  };
}
