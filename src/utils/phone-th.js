/**
 * ShipCode: Thai phone numbers typed as drivers know them ("080 961 9658", "0809619658", "+66 80…")
 * to E.164 ("+66809619658"), which the driver API expects. Returns null when it cannot be a Thai mobile/landline.
 */
export function toThaiE164(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    let digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+')) {
        if (!digits.startsWith('66')) return null;
        digits = digits.slice(2);
    } else if (digits.startsWith('66') && digits.length >= 11) {
        digits = digits.slice(2);
    }
    if (digits.startsWith('0')) digits = digits.slice(1);
    // Thai numbers without the leading 0: 8 digits (landline) or 9 digits (mobile)
    if (!/^\d{8,9}$/.test(digits)) return null;
    return `+66${digits}`;
}

/** "+66809619658" → "080 961 9658" for showing in the field. */
export function formatThaiLocal(e164) {
    const match = /^\+66(\d{8,9})$/.exec(String(e164 ?? ''));
    if (!match) return '';
    const local = `0${match[1]}`;
    return local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
}
