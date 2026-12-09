import { nextJob, todayStats } from '../src/utils/home-today';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'th' } }));

const at = (hh) => `2026-12-06T${hh}:00:00+07:00`;
const place = (id) => ({ id, name: id, location: { coordinates: [100.5, 13.7] } });
const single = (id, status, hh, extra = {}) => ({ id, status, scheduled_at: at(hh), payload: { pickup: place(`${id}-p`), dropoff: place(`${id}-d`) }, ...extra });
const multi = (id, status, hh, tracked = []) => ({
    id,
    status,
    scheduled_at: at(hh),
    payload: { waypoints: ['CW', 'SP', 'EM', 'IC', 'MB'].map((name, i) => ({ ...place(`${id}-${name}`), tracking: tracked[i] })) },
});

describe('home: next job', () => {
    it('is null when nothing is started', () => {
        expect(nextJob([single('a', 'dispatched', '09'), single('b', 'completed', '08')])).toBeNull();
    });

    it('takes the earliest started job and the stop it is heading to', () => {
        const job = nextJob([single('late', 'started', '15'), multi('m', 'enroute', '10', ['completed', 'completed'])]);
        expect(job.order.id).toBe('m');
        expect(job.position).toBe(3);
        expect(job.stops.length).toBe(5);
        expect(job.dropCount).toBe(4);
        expect(job.stop.place.id).toBe('m-EM');
        expect(job.stop.number).toBe(2);
    });
});

describe('home: today', () => {
    it('counts jobs, stops and deliveries for the day, once per job', () => {
        const done = single('done', 'completed', '08');
        const stats = todayStats(
            [
                single('done', 'started', '08'), // stale active copy of the finished job
                done,
                multi('m', 'enroute', '10', ['completed', 'completed']),
                single('wait', 'dispatched', '16'),
                single('other-day', 'dispatched', '09', { scheduled_at: '2026-12-07T09:00:00+07:00' }),
                single('x', 'canceled', '11'),
            ],
            '2026-12-06'
        );
        expect(stats.jobs).toEqual({ total: 3, done: 1, active: 1 });
        expect(stats.stops).toEqual({ total: 9, done: 4, active: 1 });
        expect(stats.drops).toEqual({ total: 6, done: 2, active: 1 });
    });
});

describe('home screen (2R)', () => {
    const React = require('react');
    const ReactTestRenderer = require('react-test-renderer');
    const mockNavigate = jest.fn();
    let mockOrders = [];
    let mockOnline = true;
    let mockError = null;
    const mockReload = jest.fn();
    const mockToggle = jest.fn(async () => {});
    jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
    jest.doMock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
    jest.doMock('react-native-linear-gradient', () => () => null);
    jest.doMock('react-native-config', () => ({ __esModule: true, default: {} }));
    jest.doMock('../src/utils/format', () => ({ titleize: (s) => s }));
    jest.doMock('react-native-mmkv', () => ({
        createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], addOnValueChangedListener: () => ({ remove: () => {} }) }),
    }));
    jest.doMock('@backpackapp-io/react-native-toast', () => ({ toast: Object.assign(jest.fn(), { error: jest.fn() }) }));
    jest.doMock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
    jest.doMock('../src/components/StatusTag', () => ({ __esModule: true, default: ({ status }) => status, StatusTag: ({ status }) => status }));
    jest.doMock('tamagui', () => {
        const React = require('react');
        const { Text } = require('react-native');
        return { Text: ({ children }) => React.createElement(Text, null, children), Spinner: () => null };
    });
    jest.doMock('../src/contexts/AuthContext', () => ({
        useAuth: () => ({
            driver: { getAttribute: (key) => ({ name: 'ทดสอบ socket', 'vehicle.plate_number': 'QA-APP-001' })[key] },
            isOnline: mockOnline,
            toggleOnline: mockToggle,
            isUpdating: false,
        }),
    }));
    jest.doMock('../src/contexts/OrderManagerContext', () => ({
        useOrderManager: () => ({
            allActiveOrders: mockOrders,
            allRecentOrders: [],
            isFetchingActiveOrders: false,
            activeOrdersError: mockError,
            reloadActiveOrders: mockReload,
            reloadRecentOrders: jest.fn(),
        }),
    }));

    const today = new Date();
    const todayAt = (h) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h).toISOString();
    const render = async () => {
        const Screen = require('../src/screens/DriverDashboardScreen').default;
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(React.createElement(Screen));
        });
        return renderer.root;
    };

    it('shows the started job with a button into it, and today’s counts', async () => {
        mockOrders = [
            {
                id: 'm',
                status: 'enroute',
                scheduled_at: todayAt(10),
                tracking_number: { tracking_number: 'DSV2901900948TH' },
                payload: { waypoints: ['CW', 'SP', 'EM'].map((n, i) => ({ id: n, name: n, tracking: i === 0 ? 'completed' : undefined })) },
            },
            { id: 'w', status: 'dispatched', scheduled_at: todayAt(16), payload: { pickup: { id: 'p', name: 'P' }, dropoff: { id: 'd', name: 'D' } } },
        ];
        const root = await render();
        root.findByProps({ testID: 'home-next-job' });
        root.findByProps({ testID: 'home-today' });
        await ReactTestRenderer.act(async () => root.findByProps({ testID: 'home-go-on' }).props.onPress());
        expect(mockNavigate).toHaveBeenCalledWith('DriverTaskTab', { screen: 'Order', params: { order: mockOrders[0] } });
    });

    it('has no next-job card before any job is started', async () => {
        mockOrders = [{ id: 'w', status: 'dispatched', scheduled_at: todayAt(16), payload: { pickup: { id: 'p', name: 'P' }, dropoff: { id: 'd', name: 'D' } } }];
        const root = await render();
        expect(root.findAllByProps({ testID: 'home-next-job' })).toHaveLength(0);
        root.findByProps({ testID: 'home-today' });
    });

    it('4G: an icon box when there are no jobs, with Go online when offline and Try again when the load failed', async () => {
        mockOrders = [];
        let root = await render();
        root.findByProps({ testID: 'home-jobs-empty' });

        mockOnline = false;
        root = await render();
        await ReactTestRenderer.act(async () => root.findByProps({ testID: 'home-jobs-offline-action' }).props.onPress());
        expect(mockToggle).toHaveBeenCalledWith(true);

        mockOnline = true;
        mockError = 'offline';
        root = await render();
        await ReactTestRenderer.act(async () => root.findByProps({ testID: 'home-jobs-error-action' }).props.onPress());
        expect(mockReload).toHaveBeenCalled();
        mockError = null;
    });
});
