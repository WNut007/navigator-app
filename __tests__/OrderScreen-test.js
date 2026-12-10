import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

// the first test loads the whole job screen (maps, SDK, translations): slow on CI runners
jest.setTimeout(20000);

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
const mockNext = jest.fn();
const mockReload = jest.fn();
const mockUpdate = jest.fn();
const mockStart = jest.fn();
const mockToastError = jest.fn();

const get = (obj, path, fallback) => {
    const value = path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
    return value === undefined ? fallback : value;
};

jest.mock('@fleetbase/sdk', () => {
    class Order {
        constructor(attributes) {
            this.attributes = attributes ?? {};
            this.id = this.attributes.id;
            this.adapter = {};
        }
        setAdapter() {
            return this;
        }
        getAttribute(path, fallback) {
            return get(this.attributes, path, fallback);
        }
        isAttributeFilled(path) {
            return Boolean(get(this.attributes, path));
        }
        serialize() {
            return this.attributes;
        }
        get isNotStarted() {
            return ['created', 'dispatched'].includes(this.attributes.status);
        }
        get isInProgress() {
            return !['created', 'dispatched', 'completed', 'canceled'].includes(this.attributes.status);
        }
        get isCanceled() {
            return this.attributes.status === 'canceled';
        }
        getNextActivity(...args) {
            return mockNext(...args);
        }
        updateActivity(...args) {
            return mockUpdate(...args);
        }
        start(...args) {
            return mockStart(...args);
        }
        reload(...args) {
            return mockReload(...args);
        }
    }
    class Place {
        constructor(attributes) {
            this.attributes = attributes ?? {};
            this.id = this.attributes.id;
        }
        getAttribute(path, fallback) {
            return get(this.attributes, path, fallback);
        }
        serialize() {
            return this.attributes;
        }
    }
    return { Order, Place };
});
jest.mock('react-native-mmkv', () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], addOnValueChangedListener: () => ({ remove: () => {} }) }) }));
jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@gorhom/portal', () => ({ PortalHost: () => null }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('tamagui', () => {
    const React = require('react');
    const { Text } = require('react-native');
    return { Text: ({ children }) => React.createElement(Text, null, children), Spinner: () => null };
});
jest.mock('../src/utils/toast', () => ({ toast: { error: (...a) => mockToastError(...a), success: jest.fn() } }));
jest.mock('../src/utils/location', () => ({
    getCoordinates: (place) => [place.getAttribute('location.coordinates.1'), place.getAttribute('location.coordinates.0')],
    restoreFleetbasePlace: (data) => data,
}));
jest.mock('../src/contexts/AuthContext', () => ({ useAuth: () => ({ driver: { id: 'd' } }) }));
jest.mock('../src/contexts/OrderManagerContext', () => ({ useOrderManager: () => ({ updateStorageOrder: jest.fn(), setDimissedOrders: jest.fn() }) }));
jest.mock('../src/contexts/TempStoreContext', () => ({ useTempStore: () => ({ store: {}, removeValue: jest.fn() }) }));
let mockSocketHandler = null;
const mockListen = async (channel, handler) => {
    mockSocketHandler = handler;
    return { stop: jest.fn() };
};
jest.mock('../src/hooks/use-socket-cluster-client', () => () => ({ listen: mockListen }));
const mockAdapter = {};
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: mockAdapter }));
jest.mock('../src/hooks/use-promise-with-loading', () => () => ({ runWithLoading: (p) => p, isLoading: () => false }));
for (const name of ['LiveOrderRoute', 'OrderPayloadEntities', 'OrderDocumentFiles', 'OrderProofOfDelivery', 'CurrentDestinationSelect', 'LoadingOverlay', 'DestinationChangedAlert']) {
    jest.mock(`../src/components/${name}`, () => () => null);
}
jest.mock('../src/components/StatusTag', () => () => null);
jest.mock('../src/components/OrderMoreDetails', () => ({ __esModule: true, default: () => null, stopName: (stop) => (stop?.number ? `Stop ${stop.number} · ${stop.place?.name ?? ''}` : stop?.place?.name ?? '') }));
jest.mock('../src/components/OrderActivitySelect', () => {
    const React = require('react');
    return React.forwardRef(() => null);
});

const job = (extra = {}) => ({
    id: 'order_1',
    status: 'started',
    tracking_number: { tracking_number: 'DSV8527678535TH' },
    scheduled_at: '2026-12-07T06:00:00+07:00',
    pod_required: true,
    pod_method: 'signature',
    customer: { name: 'คุณสมหญิง', phone: '+66812345678' },
    payload: {
        pickup: { id: 'p1', name: 'CHATUCHAK WEEKEND MARKET', street1: '587/10', phone: '021234567', location: { coordinates: [100.55, 13.8] } },
        dropoff: { id: 'd1', name: 'CENTRAL LADPRAO', street1: '1693', location: { coordinates: [100.56, 13.81] } },
        entities: [{ id: 'e1' }],
        current_waypoint: 'p1',
    },
    ...extra,
});

const render = async (order) => {
    const OrderScreen = require('../src/screens/OrderScreen').default;
    let renderer;
    await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<OrderScreen route={{ params: { order } }} />);
    });
    return renderer;
};
const texts = (renderer) =>
    renderer.root
        .findAll((node) => typeof node.props.children === 'string' || Array.isArray(node.props.children))
        .map((node) => [].concat(node.props.children).filter((c) => typeof c === 'string').join(''))
        .join('|');

describe('OrderScreen', () => {
    beforeEach(() => {
        mockNext.mockReset();
        mockUpdate.mockReset();
        mockStart.mockReset();
        mockToastError.mockReset();
        mockReload.mockReset();
    });

    it('shows a started job with the next step on the slide button', async () => {
        mockNext.mockResolvedValue([{ code: 'driver_enroute', status: 'Driver Enroute' }]);
        const renderer = await render(job());
        const all = texts(renderer);
        expect(all).toContain('DSV8527678535TH');
        expect(all).toContain('Going to pick up at');
        expect(all).toContain('CHATUCHAK WEEKEND MARKET');
        expect(all).toContain('Proof: Signature');
        expect(renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.accessibilityLabel).toBe('Heading to pickup');
    });

    it('reloads once for the burst of socket events of one status change, and not for the status it already has', async () => {
        mockNext.mockResolvedValue([]);
        const { Order } = require('@fleetbase/sdk');
        mockReload.mockResolvedValue(new Order(job({ status: 'completed' })));
        const renderer = await render(job());
        jest.useFakeTimers();
        try {
            await ReactTestRenderer.act(async () => {
                for (let i = 0; i < 4; i++) mockSocketHandler({ event: 'order.updated', data: { status: 'completed' } });
                jest.advanceTimersByTime(1000);
            });
            expect(mockReload).toHaveBeenCalledTimes(1);

            await ReactTestRenderer.act(async () => {
                mockSocketHandler({ event: 'order.completed', data: { status: 'completed' } });
                jest.advanceTimersByTime(1000);
            });
            expect(mockReload).toHaveBeenCalledTimes(1);
            await ReactTestRenderer.act(async () => renderer.unmount());
        } finally {
            jest.useRealTimers();
        }
    });

    it('sends the only next step when the driver slides', async () => {
        const step = { code: 'driver_enroute', status: 'Driver Enroute' };
        mockNext.mockResolvedValue([step]);
        const { Order } = require('@fleetbase/sdk');
        mockUpdate.mockResolvedValue(new Order(job({ status: 'driver_enroute' })));
        const renderer = await render(job());
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        expect(mockUpdate).toHaveBeenCalledWith({ activity: step, proof: undefined });
    });

    it('opens the delivered screen when the last step completes the job', async () => {
        const step = { code: 'delivered', status: 'Delivered', require_pod: false };
        mockNext.mockResolvedValue([step]);
        const { Order } = require('@fleetbase/sdk');
        mockUpdate.mockResolvedValue(new Order(job({ status: 'completed' })));
        mockNav.replace.mockReset();
        const renderer = await render(job({ status: 'arrived', pod_required: false }));
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        expect(mockNav.replace).toHaveBeenCalledWith('JobDone', expect.objectContaining({ order: expect.objectContaining({ status: 'completed' }) }));
    });

    it('shows numbered drops, lets the driver pick the next one and names the step', async () => {
        const multiJob = job({
            payload: {
                pickup: { id: 'p1', name: 'CENTRAL WORLD', complete: true, location: { coordinates: [100.54, 13.74] } },
                dropoff: null,
                waypoints: [
                    { id: 'w1', name: 'SIAM PARAGON', complete: true, location: { coordinates: [100.53, 13.74] } },
                    { id: 'w2', name: 'EMQUARTIER', complete: false, customer: { name: 'คุณสมหญิง', phone: '0812345678' }, location: { coordinates: [100.56, 13.73] } },
                    { id: 'w3', name: 'ICONSIAM', complete: false, location: { coordinates: [100.51, 13.72] } },
                ],
                current_waypoint: null,
            },
        });
        mockNext.mockResolvedValue([{ code: 'arrived', status: 'Arrived' }]);
        const renderer = await render(multiJob);
        const all = texts(renderer);
        expect(all).toContain('Delivered 1 of 3');
        expect(all).toContain('Call คุณสมหญิง');
        expect(all).toContain('Navigate to stop 2');
        // the contact card names the recipient of the stop being worked on, not "No customer name"
        expect(all).toContain('Recipient · Stop 2 · EMQUARTIER');
        expect(all).not.toContain('No customer name');
        expect(renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.accessibilityLabel).toBe('Arrived at stop 2');

        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'change-stop' }).props.onPress());
        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'choose-stop-3' }).props.onPress());
        expect(texts(renderer)).toContain('Navigate to stop 3');
        // stop 3 has no recipient: fall back to the job's customer
        expect(texts(renderer)).toContain('Customer');
        expect(mockNext).toHaveBeenLastCalledWith({ waypoint: 'w3' });

        // the step goes to the chosen stop too
        const { Order } = require('@fleetbase/sdk');
        mockUpdate.mockResolvedValue(new Order(multiJob));
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        expect(mockUpdate).toHaveBeenCalledWith({ activity: { code: 'arrived', status: 'Arrived' }, proof: undefined, waypoint: 'w3' });
    });

    it('shows a short banner, not a dialog, when a drop is finished', async () => {
        const payload = (doneCount) => ({
            pickup: { id: 'p1', name: 'CENTRALWORLD', complete: true },
            dropoff: null,
            waypoints: [
                { id: 'w1', name: 'SIAM PARAGON', complete: doneCount > 0 },
                { id: 'w2', name: 'EMQUARTIER', complete: false },
                { id: 'w3', name: 'ICONSIAM', complete: false },
            ],
            current_waypoint: null,
        });
        const step = { code: 'delivered', status: 'Delivered', complete: true, require_pod: false };
        mockNext.mockResolvedValue([step]);
        const { Order } = require('@fleetbase/sdk');
        mockUpdate.mockResolvedValue(new Order(job({ status: 'enroute', payload: payload(1) })));
        const renderer = await render(job({ status: 'enroute', payload: payload(0) }));
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        const banner = texts({ root: renderer.root.findByProps({ testID: 'stop-done' }) });
        expect(banner).toContain('Delivered stop 1 · SIAM PARAGON');
        expect(banner).toContain('Next: stop 2 · EMQUARTIER');
        // the banner closes itself after 3 s: unmount so its timer does not outlive the test
        await ReactTestRenderer.act(async () => renderer.unmount());
    });

    it('asks the server for the next step again after a step that keeps the status (enroute → arrived)', async () => {
        const { Order } = require('@fleetbase/sdk');
        mockNext.mockResolvedValueOnce([{ code: 'enroute', status: 'Enroute' }]).mockResolvedValueOnce([{ code: 'arrived', status: 'Arrived' }]);
        mockUpdate.mockResolvedValue(new Order(job()));
        const renderer = await render(job());
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        expect(mockNext).toHaveBeenCalledTimes(2);
        expect(renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.accessibilityLabel).toBe('Arrived at pickup');
    });

    it('reloads the job and its steps when the server refuses a step', async () => {
        const { Order } = require('@fleetbase/sdk');
        mockNext.mockResolvedValueOnce([{ code: 'arrived', status: 'Arrived' }]).mockResolvedValueOnce([{ code: 'driver_enroute', status: 'Driver Enroute' }]);
        mockUpdate.mockRejectedValue(new Error('ขั้นตอนนี้ยังทำไม่ได้สำหรับออเดอร์นี้'));
        mockReload.mockResolvedValue(new Order(job()));
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const renderer = await render(job());
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.onAccessibilityAction();
        });
        expect(mockToastError).toHaveBeenCalled();
        expect(mockReload).toHaveBeenCalled();
        expect(mockNext).toHaveBeenCalledTimes(2);
        expect(renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.accessibilityLabel).toBe('Heading to pickup');
    });

    it('lets the server pick the stop when the driver has not chosen one', async () => {
        mockNext.mockResolvedValue([{ code: 'driver_enroute', status: 'Driver Enroute' }]);
        await render(job());
        expect(mockNext).toHaveBeenLastCalledWith({});
    });

    it('names the shared "delivered" step "Picked up" while at the pickup of a multi-drop job', async () => {
        const multiJob = job({
            payload: {
                pickup: { id: 'p1', name: 'CENTRALWORLD', complete: false },
                dropoff: null,
                waypoints: [
                    { id: 'w1', name: 'SIAM PARAGON', complete: false },
                    { id: 'w2', name: 'EMQUARTIER', complete: false },
                ],
                current_waypoint: 'p1',
            },
        });
        mockNext.mockResolvedValue([{ code: 'delivered', status: 'Delivered', complete: true }]);
        const renderer = await render(multiJob);
        expect(renderer.root.findByProps({ testID: 'slide-to-confirm' }).props.accessibilityLabel).toBe('Picked up');
        expect(texts(renderer)).toContain('Navigate to pickup');
    });

    it('offers to start a dispatched job', async () => {
        mockStart.mockRejectedValue(new Error('server down'));
        const renderer = await render(job({ status: 'dispatched' }));
        const slide = renderer.root.findByProps({ testID: 'slide-to-confirm' });
        expect(slide.props.accessibilityLabel).toBe('Slide to start the job');
        await ReactTestRenderer.act(async () => {
            slide.props.onAccessibilityAction();
        });
        expect(mockStart).toHaveBeenCalled();
        expect(mockToastError).toHaveBeenCalledWith('server down');
        expect(mockNext).not.toHaveBeenCalled();
    });

    it('shows the done banner for a completed job', async () => {
        const renderer = await render(job({ status: 'completed' }));
        expect(texts(renderer)).toContain('Job delivered');
        expect(renderer.root.findAllByProps({ testID: 'slide-to-confirm' }).length).toBe(0);
    });
});

describe('JobListCard multi-drop', () => {
    it('shows the drop count, the next drop and numbered dots', async () => {
        const JobListCard = require('../src/components/JobListCard').default;
        const order = {
            id: 'm1',
            status: 'started',
            tracking_number: { tracking_number: 'DSV5521907364TH' },
            payload: {
                pickup: { id: 'p', name: 'CENTRAL WORLD', complete: true },
                waypoints: [
                    { id: 'w1', name: 'SIAM PARAGON', complete: true },
                    { id: 'w2', name: 'EMQUARTIER', complete: false, district: 'วัฒนา', province: 'กรุงเทพฯ', postal_code: '10110' },
                    { id: 'w3', name: 'ICONSIAM', complete: false },
                    { id: 'w4', name: 'THE MALL BANGKAPI', complete: false },
                ],
            },
        };
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<JobListCard order={order} onPress={() => {}} />);
        });
        const all = texts(renderer);
        expect(all).toContain('4 drops');
        expect(all).toContain('EMQUARTIER');
        expect(all).toContain('วัฒนา กรุงเทพฯ 10110');
        expect(all).toContain('Delivered 1 of 4');
        expect(all).not.toContain('THE MALL BANGKAPI');
    });
});
