import { coalesce } from '../src/utils/coalesce';

describe('coalesce', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('makes one call for a burst, and another for a later one', () => {
        const fn = jest.fn();
        const run = coalesce(fn, 400);
        run();
        run();
        run();
        run();
        jest.advanceTimersByTime(399);
        expect(fn).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        expect(fn).toHaveBeenCalledTimes(1);
        run();
        jest.advanceTimersByTime(400);
        expect(fn).toHaveBeenCalledTimes(2);
    });

    it('does nothing after cancel', () => {
        const fn = jest.fn();
        const run = coalesce(fn, 400);
        run();
        run.cancel();
        jest.advanceTimersByTime(1000);
        expect(fn).not.toHaveBeenCalled();
    });
});
