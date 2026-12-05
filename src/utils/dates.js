import * as dateFns from 'date-fns';
import { th, enUS } from 'date-fns/locale';
import I18n from 'react-native-i18n';

// ShipCode: date-fns with the app language applied (Thai month/day names, C.E. years).
// Every screen imports date functions from here instead of 'date-fns'.
export * from 'date-fns';

const currentLocale = () => (String(I18n.locale ?? 'en').startsWith('th') ? th : enUS);

export function format(date, formatString, options = {}) {
    return dateFns.format(date, formatString, { locale: currentLocale(), ...options });
}

export function formatDistance(date, baseDate, options = {}) {
    return dateFns.formatDistance(date, baseDate, { locale: currentLocale(), ...options });
}

export function formatDistanceToNow(date, options = {}) {
    return dateFns.formatDistanceToNow(date, { locale: currentLocale(), ...options });
}

export function formatRelative(date, baseDate, options = {}) {
    return dateFns.formatRelative(date, baseDate, { locale: currentLocale(), ...options });
}

/**
 * ShipCode: the local calendar day ("yyyy-MM-dd") an order belongs to: its scheduled time, else its
 * creation time. Compared on the phone's local date, so a job at 06:00 Bangkok time (23:00 UTC the
 * day before) lands on the right day. Null when the order has no usable date.
 */
export function orderLocalDay(order) {
    const raw = order?.scheduled_at ?? order?.created_at;
    if (!raw) return null;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return null;
    return dateFns.format(date, 'yyyy-MM-dd');
}
