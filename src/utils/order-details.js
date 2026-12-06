// ShipCode (4D): plain data helpers for the job screen's recipient card and "More details" section.
// Kept free of React so they can be unit tested with console-shaped orders.

const text = (value) => (typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim());

const stopKeys = (place) => [place?.id, place?.uuid, place?.public_id, place?.waypoint_id, place?.waypoint_uuid, place?.place_uuid].filter(Boolean);

const personOf = (value) => {
    if (!value || typeof value !== 'object') return null;
    const name = text(value.name);
    const phone = text(value.phone);
    return name || phone ? { name, phone } : null;
};

/**
 * Who the driver should contact. Multi-drop jobs: the recipient of the stop being worked on (the current
 * stop, else the next one not done, else the last stop). Plain jobs: the order's customer, else the
 * drop-off's recipient. Null when nobody is known, so the card is hidden instead of "no customer name".
 */
export function recipientFor(customer, stops = []) {
    const drops = stops.filter((stop) => stop.role !== 'pickup');
    if (stops.length > 2) {
        const stop = stops.find((item) => item.current) ?? drops.find((item) => !item.done) ?? drops[drops.length - 1];
        const person = personOf(stop?.place?.customer);
        if (person) return { ...person, stop };
        const fallback = personOf(customer);
        return fallback ? { ...fallback, stop: null } : null;
    }
    const person = personOf(customer) ?? personOf(drops[drops.length - 1]?.place?.customer);
    return person ? { ...person, stop: null } : null;
}

/** The stop a record (proof, item) belongs to, by any id the server may use for it. */
export function stopFor(id, stops = []) {
    if (!id) return null;
    return stops.find((stop) => stopKeys(stop.place).includes(id)) ?? null;
}

export function proofKind(proof) {
    const hint = `${proof?.type ?? ''} ${proof?.remarks ?? ''}`.toLowerCase();
    if (hint.includes('signature')) return 'signature';
    if (hint.includes('photo')) return 'photo';
    if (hint.includes('scan') || hint.includes('qr')) return 'scan';
    if (typeof proof?.raw === 'string' && proof.raw.startsWith('data:image')) return 'signature';
    return proof?.url ? 'photo' : 'scan';
}

const DEFAULT_REMARKS = /^verified by (signature|photo|scan|qr)/i;

/**
 * One row per proof, photos taken together at the same stop shown as one row ("Photo (2)").
 * Rows keep the server's order (oldest first).
 */
export function proofRows(proofs = [], stops = []) {
    const rows = [];
    (Array.isArray(proofs) ? proofs : []).forEach((proof) => {
        if (!proof) return;
        const kind = proofKind(proof);
        // `stop` is the stop's place id (payload.waypoints[].id); subject_uuid is an internal record id
        const subject = proof.stop ?? proof.waypoint ?? proof.subject_id ?? proof.subject?.id ?? proof.subject_uuid ?? null;
        const stop = stopFor(subject, stops) ?? stopFor(proof.subject_uuid, stops);
        const image = kind === 'signature' ? proof.raw ?? proof.url : kind === 'photo' ? proof.url ?? proof.raw : null;
        const remarks = text(proof.remarks);
        const note = remarks && !DEFAULT_REMARKS.test(remarks) ? remarks : '';
        const code = kind === 'scan' ? text(proof.data?.code ?? proof.code ?? (typeof proof.raw === 'string' && !proof.raw.startsWith('data:') ? proof.raw : '')) : '';
        const same = kind === 'photo' ? rows.find((row) => row.kind === 'photo' && row.stop === stop && subject) : null;
        if (same) {
            same.images.push(image);
            same.count += 1;
            return;
        }
        rows.push({ id: proof.id ?? `${kind}-${rows.length}`, kind, stop, images: image ? [image] : [], count: 1, note, code, createdAt: proof.created_at ?? null });
    });
    return rows;
}

const number = (value) => {
    const parsed = typeof value === 'number' ? value : parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const trimNumber = (value) => String(Math.round(value * 100) / 100);

/** Facts line for an item: tracking number · weight · size · description. */
export function itemFacts(entity) {
    const parts = [];
    const tracking = entity?.tracking_number?.tracking_number ?? entity?.tracking ?? entity?.internal_id ?? entity?.sku;
    if (tracking) parts.push(text(tracking));
    const weight = number(entity?.weight);
    if (weight) parts.push(`${trimNumber(weight)} ${text(entity?.weight_unit) || 'kg'}`);
    const [length, width, height] = [number(entity?.length), number(entity?.width), number(entity?.height)];
    if (length && width && height) parts.push(`${trimNumber(length)}×${trimNumber(width)}×${trimNumber(height)} ${text(entity?.dimensions_unit) || 'cm'}`);
    const description = text(entity?.description);
    if (description) parts.push(description);
    return parts.join(' · ');
}

export function itemQuantity(entity) {
    const quantity = number(entity?.meta?.quantity ?? entity?.quantity ?? entity?.meta?.qty);
    return quantity ? Math.round(quantity) : 1;
}

/**
 * Items grouped by the stop they go to, in stop order; items with no known stop come last in a group
 * with stop null. A plain job gets one group with stop null.
 */
export function itemGroups(entities = [], stops = []) {
    const list = (Array.isArray(entities) ? entities : []).filter(Boolean);
    if (!list.length) return [];
    const groups = [];
    const loose = [];
    list.forEach((entity) => {
        const stop = stops.length > 2 ? stopFor(entity.destination ?? entity.destination_uuid, stops) : null;
        if (!stop) {
            loose.push(entity);
            return;
        }
        let group = groups.find((item) => item.stop === stop);
        if (!group) {
            group = { stop, items: [] };
            groups.push(group);
        }
        group.items.push(entity);
    });
    groups.sort((a, b) => stops.indexOf(a.stop) - stops.indexOf(b.stop));
    if (loose.length) groups.push({ stop: null, items: loose });
    return groups;
}

export function itemCount(entities = []) {
    return (Array.isArray(entities) ? entities : []).filter(Boolean).reduce((sum, entity) => sum + itemQuantity(entity), 0);
}

export function fileKind(file) {
    const type = text(file?.content_type).toLowerCase();
    const name = text(file?.original_filename ?? file?.url).toLowerCase();
    if (type.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic)(\?|$)/.test(name)) return 'image';
    if (type === 'application/pdf' || /\.pdf(\?|$)/.test(name)) return 'pdf';
    return 'file';
}

export function fileName(file) {
    return text(file?.original_filename) || text(file?.url?.split('/')?.pop()?.split('?')?.[0]) || '-';
}

export function fileSize(bytes) {
    const size = number(bytes);
    if (!size) return '';
    if (size < 1024) return `${Math.round(size)} B`;
    if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
    return `${trimNumber(Math.round((size / (1024 * 1024)) * 10) / 10)} MB`;
}
