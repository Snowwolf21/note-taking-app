/**
 * What the paid services cost, by feature: built from UsageEvent rows by `npm run usage:report`. Prices are
 * yours to set (USAGE_PRICE_RESEND=0.0004 and so on, in US dollars per unit) because they depend on your plans;
 * a provider without one is counted but not priced, and the report says which prices are missing.
 */

export interface UsageRow {
  provider: string;
  feature: string;
  userId: string | null;
  units: number;
  ok: boolean;
}

export interface UsageLine {
  provider: string;
  feature: string;
  calls: number;
  failed: number;
  /** Billable units: only calls that succeeded. */
  units: number;
  /** Distinct signed-in users behind the calls (emails before sign-in have none). */
  users: number;
  /** null when the provider has no price set. */
  cost: number | null;
  costPerAccountPerMonth: number | null;
}

export interface UsageSummary {
  days: number;
  accounts: number;
  lines: UsageLine[];
  /** Sum of the priced lines. */
  total: number;
  totalPerAccountPerMonth: number | null;
  missingPrices: string[];
}

/** USAGE_PRICE_<PROVIDER> settings, in US dollars per unit. */
export function unitPrices(env: Record<string, string | undefined>): Record<string, number> {
  const prices: Record<string, number> = {};
  for (const [name, value] of Object.entries(env)) {
    const match = /^USAGE_PRICE_([A-Z]+)$/.exec(name);
    const price = Number(value);
    if (match && value?.trim() && Number.isFinite(price) && price >= 0) prices[match[1].toLowerCase()] = price;
  }
  return prices;
}

export function summarizeUsage(rows: UsageRow[], { days, accounts, prices }: { days: number; accounts: number; prices: Record<string, number> }): UsageSummary {
  const toMonth = 30 / days;
  const groups = new Map<string, { line: UsageLine; users: Set<string> }>();
  for (const row of rows) {
    const key = `${row.provider}\u0000${row.feature}`;
    let group = groups.get(key);
    if (!group) {
      group = { line: { provider: row.provider, feature: row.feature, calls: 0, failed: 0, units: 0, users: 0, cost: null, costPerAccountPerMonth: null }, users: new Set() };
      groups.set(key, group);
    }
    group.line.calls++;
    if (row.ok) group.line.units += row.units;
    else group.line.failed++;
    if (row.userId) group.users.add(row.userId);
  }

  const lines = [...groups.values()].map(({ line, users }) => {
    const price = prices[line.provider];
    const cost = price === undefined ? null : line.units * price;
    return {
      ...line,
      users: users.size,
      cost,
      costPerAccountPerMonth: cost === null || accounts === 0 ? null : (cost / accounts) * toMonth,
    };
  }).sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.calls - a.calls);

  const total = lines.reduce((sum, line) => sum + (line.cost ?? 0), 0);
  return {
    days,
    accounts,
    lines,
    total,
    totalPerAccountPerMonth: accounts === 0 ? null : (total / accounts) * toMonth,
    missingPrices: [...new Set(lines.filter(line => line.cost === null).map(line => line.provider))].sort(),
  };
}

const dollars = (value: number | null) => (value === null ? '—' : `$${value < 0.01 && value > 0 ? value.toFixed(5) : value.toFixed(2)}`);

export function formatUsageReport(summary: UsageSummary): string {
  if (summary.lines.length === 0) return `No paid calls in the last ${summary.days} days.`;
  const header = ['Provider', 'Feature', 'Calls', 'Failed', 'Billed units', 'Users', 'Cost', 'Per account / month'];
  const rows = summary.lines.map(l => [l.provider, l.feature, l.calls, l.failed, l.units, l.users, dollars(l.cost), dollars(l.costPerAccountPerMonth)].map(String));
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
  const format = (cells: string[]) => cells.map((cell, i) => (i < 2 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]))).join('  ');
  const out = [
    `Paid calls in the last ${summary.days} days, ${summary.accounts} ${summary.accounts === 1 ? 'account' : 'accounts'}:`,
    '',
    format(header),
    format(widths.map(w => '-'.repeat(w))),
    ...rows.map(format),
    '',
    `Total: ${dollars(summary.total)}, about ${dollars(summary.totalPerAccountPerMonth)} per account per month.`,
  ];
  if (summary.missingPrices.length) {
    out.push(`Not priced: ${summary.missingPrices.join(', ')}. Set ${summary.missingPrices.map(p => `USAGE_PRICE_${p.toUpperCase()}`).join(', ')} (US dollars per unit, from your plan).`);
  }
  return out.join('\n');
}
