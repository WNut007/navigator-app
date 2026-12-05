import { matchesQuery, groupJobs } from '../src/utils/job-search';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));

const order = (id, extra = {}) => ({
    id,
    status: 'dispatched',
    tracking_number: { tracking_number: `DSV${id}TH` },
    payload: { pickup: { name: 'CENTRAL WORLD', street1: '999/9 ถ.พระราม 1' }, dropoff: { name: 'SAMYAN MITRTOWN', street1: '944 ถ.พระราม 4' } },
    customer: { name: 'สมหญิง ใจดี', phone: '+66812345678' },
    ...extra,
});

describe('job search', () => {
    it('finds a job by tracking no., house no., place or customer name', () => {
        const job = order('8669558519');
        for (const q of ['DSV8669558519TH', '8669', '944', 'samyan', 'สมหญิง', 'พระราม 4', '0812345678'.slice(1)]) {
            expect(matchesQuery(job, q)).toBe(true);
        }
        expect(matchesQuery(job, 'ICONSIAM')).toBe(false);
        expect(matchesQuery(job, '')).toBe(true);
    });

    it('works on SDK models too', () => {
        const json = order('1');
        expect(matchesQuery({ id: '1', serialize: () => json }, 'central')).toBe(true);
    });
});

describe('job tabs', () => {
    const day = (d, h = 9) => new Date(2026, 11, d, h).toISOString();
    it('puts today and overdue jobs in today, later days in upcoming, finished ones in history', () => {
        const active = [order('a', { scheduled_at: day(6) }), order('b', { scheduled_at: day(7) }), order('c', { scheduled_at: day(5) }), order('d', { status: 'completed', scheduled_at: day(6) })];
        const recent = [order('e', { status: 'completed', scheduled_at: day(4) }), order('a', { scheduled_at: day(6) })];
        const groups = groupJobs(active, recent, '2026-12-06');
        expect(groups.today.map((o) => o.id)).toEqual(['a', 'c']);
        expect(groups.upcoming.map((o) => o.id)).toEqual(['b']);
        expect(groups.history.map((o) => o.id)).toEqual(['e']);
    });
});
