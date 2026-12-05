import React, { useEffect } from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { OrderManagerProvider, useOrderManager } from '../src/contexts/OrderManagerContext';
import { orderLocalDay, format } from '../src/utils/dates';

const mockQuery = jest.fn();
const mockToastError = jest.fn();
const mockFleetbase = { orders: { query: (...args) => mockQuery(...args) } };
const mockDriver = { id: 'driver_1' };

jest.mock('../src/utils/tr', () => ({ tr: (s) => s, isThai: () => false }));
jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/toast', () => ({ toast: { error: (...args) => mockToastError(...args), success: jest.fn() } }));
jest.mock('tamagui', () => ({ useTheme: () => ({ '$red-600': { val: '#dc2626' } }) }));
jest.mock('../src/contexts/AuthContext', () => ({ useAuth: () => ({ driver: mockDriver }) }));
jest.mock('../src/hooks/use-fleetbase', () => () => ({ fleetbase: mockFleetbase, adapter: {} }));
jest.mock('../src/hooks/use-storage', () => {
    const React = require('react');
    return (key, defaultValue) => React.useState(defaultValue);
});
jest.mock('../src/utils', () => ({ isArray: Array.isArray }));
jest.mock('@fleetbase/sdk', () => ({
    Order: class Order {
        constructor(json) {
            this.json = json;
            this.id = json.id;
        }
        serialize() {
            return this.json;
        }
    },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const localIso = (date) => format(date, "yyyy-MM-dd'T'HH:mm:ssXXX");

let manager;
// Mimics the Orders screen: on focus it reloads active and current orders
const FocusedOrdersScreen = () => {
    manager = useOrderManager();
    useEffect(() => {
        manager.reloadActiveOrders();
        manager.reloadCurrentOrders({}, { setLoadingFlag: false });
    }, []);
    return null;
};

const render = async () => {
    await ReactTestRenderer.act(async () => {
        ReactTestRenderer.create(
            <OrderManagerProvider>
                <FocusedOrdersScreen />
            </OrderManagerProvider>
        );
        await flush();
    });
};

describe('OrderManager order loading', () => {
    beforeEach(() => {
        mockQuery.mockReset();
        mockToastError.mockReset();
        manager = null;
    });

    it('sends one request on open instead of four', async () => {
        let resolve;
        mockQuery.mockImplementation(() => new Promise((r) => (resolve = r)));

        await render();
        await ReactTestRenderer.act(async () => {
            resolve([]);
            await flush();
        });

        const activeCalls = mockQuery.mock.calls.filter(([params]) => params.active || params.on);
        expect(activeCalls).toHaveLength(1);
        expect(activeCalls[0][0]).toMatchObject({ active: true, driver_assigned: 'driver_1' });
    });

    it("derives the selected day's orders from the active orders on the local date", async () => {
        const now = new Date();
        const today = { id: 'order_today', status: 'started', scheduled_at: localIso(now) };
        const tomorrow = { id: 'order_tomorrow', status: 'created', scheduled_at: localIso(new Date(now.getTime() + 24 * 3600 * 1000)) };
        mockQuery.mockResolvedValue([today, tomorrow].map((json) => ({ serialize: () => json })));

        await render();

        expect(manager.allActiveOrders.map((order) => order.id)).toEqual(['order_today', 'order_tomorrow']);
        expect(manager.currentOrders.map((order) => order.id)).toEqual(['order_today']);
    });

    it('keeps the cached list and shows the error when loading fails', async () => {
        mockQuery.mockResolvedValueOnce([{ serialize: () => ({ id: 'order_1', status: 'started', scheduled_at: localIso(new Date()) }) }]);
        await render();
        expect(manager.allActiveOrders).toHaveLength(1);

        mockQuery.mockRejectedValueOnce(new Error('ไม่มีสัญญาณ'));
        await ReactTestRenderer.act(async () => {
            await manager.reloadActiveOrders();
        });

        expect(manager.allActiveOrders).toHaveLength(1);
        expect(mockToastError).toHaveBeenCalledWith('ไม่มีสัญญาณ');
    });

    it('a background refresh fails without a toast', async () => {
        mockQuery.mockResolvedValueOnce([]);
        await render();

        mockQuery.mockRejectedValueOnce(new Error('timeout'));
        await ReactTestRenderer.act(async () => {
            await manager.reloadActiveOrders({}, { setLoadingFlag: false });
        });

        expect(mockToastError).not.toHaveBeenCalled();
    });
});

describe('orderLocalDay', () => {
    it('uses the local calendar day of the scheduled time', () => {
        // 23:30 UTC on the 4th is 06:30 on the 5th in Bangkok; the test runs in the machine's zone,
        // so compare with the local date of the same instant
        const instant = '2026-12-04T23:30:00Z';
        expect(orderLocalDay({ scheduled_at: instant })).toBe(format(new Date(instant), 'yyyy-MM-dd'));
    });

    it('falls back to created_at and returns null without a date', () => {
        expect(orderLocalDay({ created_at: '2026-12-05T10:00:00+07:00' })).toBe(format(new Date('2026-12-05T10:00:00+07:00'), 'yyyy-MM-dd'));
        expect(orderLocalDay({})).toBeNull();
        expect(orderLocalDay({ scheduled_at: 'not a date' })).toBeNull();
    });
});
