/**
 * ShipCode: turns a burst of calls into one call, made `wait` ms after the last of them.
 * Completing an order sends several socket events in the same second; each one used to reload the order.
 */
export function coalesce(fn, wait = 400) {
    let timer = null;
    const run = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            timer = null;
            fn();
        }, wait);
    };
    run.cancel = () => {
        clearTimeout(timer);
        timer = null;
    };
    return run;
}

export default coalesce;
