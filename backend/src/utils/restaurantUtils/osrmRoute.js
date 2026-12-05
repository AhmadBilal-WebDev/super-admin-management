import {
    parseLatLng,
    downsampleCoordinates,
} from "./deliveryTrackingGeo.js";

const DEFAULT_OSRM_BASE =
    process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const OSRM_TIMEOUT_MS = Number(process.env.OSRM_TIMEOUT_MS || 8000);

/**
 * Free OSRM driving route. Cached by callers — do not hit on every GPS tick.
 * Override base URL via OSRM_BASE_URL if you self-host later.
 */
const fetchOsrmDrivingRoute = async (from, to) => {
    const origin = parseLatLng(from?.latitude, from?.longitude);
    const destination = parseLatLng(to?.latitude, to?.longitude);

    if (!origin || !destination) {
        return {
            ok: false,
            message: "Valid from/to coordinates are required",
        };
    }

    const base = String(DEFAULT_OSRM_BASE).replace(/\/$/, "");
    const path = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
    const url = `${base}/route/v1/driving/${path}?overview=full&geometries=geojson&steps=false`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

    try {
        const response = await fetch(url, {
            method: "GET",
            signal: controller.signal,
            headers: { Accept: "application/json" },
        });

        if (!response.ok) {
            return {
                ok: false,
                message: `OSRM HTTP ${response.status}`,
            };
        }

        const data = await response.json();
        if (data?.code !== "Ok" || !Array.isArray(data.routes) || !data.routes[0]) {
            return {
                ok: false,
                message: data?.message || "OSRM route not found",
            };
        }

        const route = data.routes[0];
        const rawCoords = Array.isArray(route.geometry?.coordinates)
            ? route.geometry.coordinates
            : [];

        const coordinates = downsampleCoordinates(
            rawCoords
                .map(([lng, lat]) => parseLatLng(lat, lng))
                .filter(Boolean),
            120
        );

        return {
            ok: true,
            provider: "osrm",
            distanceMeters: Math.round(Number(route.distance) || 0),
            durationSeconds: Math.round(Number(route.duration) || 0),
            coordinates,
            from: origin,
            to: destination,
            fetchedAt: new Date(),
        };
    } catch (error) {
        const aborted = error?.name === "AbortError";
        return {
            ok: false,
            message: aborted
                ? "OSRM request timed out"
                : error?.message || "OSRM request failed",
        };
    } finally {
        clearTimeout(timer);
    }
};

export { fetchOsrmDrivingRoute, DEFAULT_OSRM_BASE };
export default fetchOsrmDrivingRoute;
