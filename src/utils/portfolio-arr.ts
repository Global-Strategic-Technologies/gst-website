/**
 * M&A Portfolio — combined ARR in US dollars.
 *
 * Each project's `arrNumeric` is stored in its source currency (the schema
 * contract in `src/schemas/portfolio.ts`), so the card shows the figure the
 * report used. The page's combined-ARR headline is a dollar figure, so the
 * sum converts every record to USD first. Adding raw amounts would count
 * €120M or C$85M as $120M or $85M.
 *
 * The rates are fixed and approximate. The headline is a rounded "$X.XB+",
 * so a live feed would add a build-time dependency without changing what
 * the page shows. Refresh the table when a new currency is added, or when
 * the rates drift far enough to move the rounded total.
 */
import type { Currency } from '../schemas/portfolio';

/** Date the rates below were taken (early-December 2026 market rates). */
export const FX_RATES_AS_OF = '2026-12-06';

/**
 * US dollars per one unit of each supported currency.
 * Typed against `Currency`, so adding a currency to the schema fails the
 * type check until it has a rate here.
 */
export const USD_PER_UNIT: Readonly<Record<Currency, number>> = {
  USD: 1,
  EUR: 1.083,
  GBP: 1.3,
  JPY: 0.00624,
  AUD: 0.659,
  CAD: 0.702,
};

/** Convert an amount in `currency` to US dollars. */
export function toUsd(amount: number, currency: Currency): number {
  return amount * USD_PER_UNIT[currency];
}

/** Sum of every project's ARR, converted to US dollars. */
export function combinedArrUsd(
  projects: ReadonlyArray<{ arrNumeric: number; currency: Currency }>
): number {
  return projects.reduce((sum, p) => sum + toUsd(p.arrNumeric, p.currency), 0);
}
