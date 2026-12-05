const toFiniteNumber = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = typeof value === "number" ? value : Number(String(value).trim());
    return Number.isFinite(n) ? n : null;
};

const parseLatLng = (latitude, longitude) => {
    const lat = toFiniteNumber(latitude);
    const lng = toFiniteNumber(longitude);
    if (lat === null || lng === null) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { latitude: lat, longitude: lng };
};

/** Haversine distance in meters */
const distanceMeters = (a, b) => {
    if (!a || !b) return null;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(b.latitude - a.latitude);
    const dLng = toRad(b.longitude - a.longitude);
    const lat1 = toRad(a.latitude);
    const lat2 = toRad(b.latitude);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

const downsampleCoordinates = (points, maxPoints = 120) => {
    if (!Array.isArray(points) || points.length <= maxPoints) {
        return Array.isArray(points) ? points : [];
    }

    const result = [];
    const step = (points.length - 1) / (maxPoints - 1);

    for (let i = 0; i < maxPoints; i += 1) {
        const idx = Math.round(i * step);
        result.push(points[idx]);
    }

    return result;
};

export { toFiniteNumber, parseLatLng, distanceMeters, downsampleCoordinates };
