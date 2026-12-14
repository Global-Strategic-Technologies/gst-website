import { SUPPORTED_CURRENCIES } from '@/schemas/portfolio';
import { projects } from '@/data/ma-portfolio';
import { USD_PER_UNIT, combinedArrUsd, toUsd } from '@/utils/portfolio-arr';

/**
 * The combined-ARR headline on /ma-portfolio is a dollar figure, but each
 * record's `arrNumeric` is in its source currency. These tests pin that the
 * sum converts before adding, so a non-USD record is not counted as dollars.
 */
describe('portfolio combined ARR in USD', () => {
  it('has a positive rate for every supported currency, and USD is 1', () => {
    for (const code of SUPPORTED_CURRENCIES) {
      expect(USD_PER_UNIT[code]).toBeGreaterThan(0);
    }
    expect(USD_PER_UNIT.USD).toBe(1);
  });

  it('converts each record before summing', () => {
    const total = combinedArrUsd([
      { arrNumeric: 100_000_000, currency: 'USD' },
      { arrNumeric: 100_000_000, currency: 'CAD' },
      { arrNumeric: 100_000_000, currency: 'EUR' },
    ]);
    expect(total).toBeCloseTo(100_000_000 * (1 + USD_PER_UNIT.CAD + USD_PER_UNIT.EUR));
    expect(toUsd(85_100_000, 'CAD')).toBeCloseTo(85_100_000 * USD_PER_UNIT.CAD);
  });

  it('differs from the raw sum when the data holds non-USD records', () => {
    const raw = projects.reduce((sum, p) => sum + p.arrNumeric, 0);
    const hasNonUsd = projects.some((p) => p.currency !== 'USD');
    expect(hasNonUsd).toBe(true);
    expect(combinedArrUsd(projects)).not.toBe(raw);
  });
});
