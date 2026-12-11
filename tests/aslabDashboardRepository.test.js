import { getDashboardPeriodRange } from '../src/services/aslabDashboardRepository';

jest.mock('../src/config/firebase', () => ({ db: {} }));

describe('dashboard period query bounds', () => {
  const reference = new Date(2026, 11, 3, 12, 0, 0);

  test('builds daily range', () => {
    const { start, end } = getDashboardPeriodRange('hari', reference);
    expect(start.getDate()).toBe(3);
    expect(start.getHours()).toBe(0);
    expect(end.getHours()).toBe(23);
  });

  test('builds seven-day and monthly ranges', () => {
    expect(getDashboardPeriodRange('minggu', reference).start.getDate()).toBe(27);
    expect(getDashboardPeriodRange('bulan', reference).start.getDate()).toBe(1);
  });
});
