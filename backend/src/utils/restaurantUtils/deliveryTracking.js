import Order from "../../models/restaurantModels/order.js";
import Branch from "../../models/superadminModels/bussiness/branch.js";
import {
    parseLatLng,
    distanceMeters,
    toFiniteNumber,
} from "./deliveryTrackingGeo.js";
import { fetchOsrmDrivingRoute } from "./osrmRoute.js";
import {
    emitDeliveryTracking,
    emitDeliveryTrackingEnded,
    orderTrackingRoom,
} from "../../socket/restaurantSocket.js";

/** Client + server: protect API/DB/OSRM from spam */
// ~3s — realtime feel without overloading socket/DB/battery
const LOCATION_MIN_INTERVAL_MS = 3000;
const DB_WRITE_MIN_INTERVAL_MS = 12000;
const DB_WRITE_MIN_DISTANCE_M = 35;
const ROUTE_REFRESH_MIN_INTERVAL_MS = 90000;
const ROUTE_REFRESH_MIN_DISTANCE_M = 180;
const BROADCAST_MIN_DISTANCE_M = 12;

/** In-memory throttle + latest GPS (DB writes are rarer than socket emits) */
const liveState = new Map();
const latestLocationCache = new Map();

const getState = (orderId) => {
    const key = String(orderId);
    if (!liveState.has(key)) {
        liveState.set(key, {
            lastAcceptAt: 0,
            lastDbAt: 0,
            lastBroadcastAt: 0,
            lastLat: null,
            lastLng: null,
            lastRouteAt: 0,
            lastRouteFromLat: null,
            lastRouteFromLng: null,
            routeInFlight: false,
            latestRoute: null,
        });
    }
    return liveState.get(key);
};

const clearLiveState = (orderId) => {
    const key = String(orderId);
    liveState.delete(key);
    latestLocationCache.delete(key);
};

const rememberLocation = (orderId, location) => {
    if (!location) return;
    latestLocationCache.set(String(orderId), location);
};

const mergeLiveOntoOrder = (order) => {
    if (!order?._id) return order;
    const key = String(order._id);
    const cachedLoc = latestLocationCache.get(key);
    if (cachedLoc) {
        order.riderLocation = cachedLoc;
    }
    const state = liveState.get(key);
    if (state?.latestRoute) {
        order.deliveryRoute = state.latestRoute;
    }
    return order;
};

const buildNavigationUrls = (from, to) => {
    if (!to) {
        return {
            googleMaps: "",
            appleMaps: "",
            osm: "",
        };
    }

    const dest = `${to.latitude},${to.longitude}`;
    const origin =
        from != null
            ? `${from.latitude},${from.longitude}`
            : null;

    return {
        googleMaps: origin
            ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=driving`
            : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`,
        appleMaps: origin
            ? `https://maps.apple.com/?saddr=${origin}&daddr=${dest}&dirflg=d`
            : `https://maps.apple.com/?daddr=${dest}&dirflg=d`,
        osm: origin
            ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${from.latitude}%2C${from.longitude}%3B${to.latitude}%2C${to.longitude}`
            : `https://www.openstreetmap.org/?mlat=${to.latitude}&mlon=${to.longitude}#map=16/${to.latitude}/${to.longitude}`,
    };
};

const formatRiderLocation = (loc) => {
    if (!loc || loc.latitude == null || loc.longitude == null) return null;
    return {
        latitude: loc.latitude,
        longitude: loc.longitude,
        heading: loc.heading ?? null,
        speed: loc.speed ?? null,
        accuracy: loc.accuracy ?? null,
        updatedAt: loc.updatedAt || null,
    };
};

const formatRoute = (route) => {
    if (!route || !Array.isArray(route.coordinates) || route.coordinates.length === 0) {
        return null;
    }

    return {
        provider: route.provider || "osrm",
        distanceMeters: route.distanceMeters ?? null,
        durationSeconds: route.durationSeconds ?? null,
        etaMinutes:
            route.durationSeconds != null
                ? Math.max(1, Math.round(route.durationSeconds / 60))
                : null,
        coordinates: route.coordinates.map((p) => ({
            latitude: p.latitude,
            longitude: p.longitude,
        })),
        fromLatitude: route.fromLatitude ?? null,
        fromLongitude: route.fromLongitude ?? null,
        toLatitude: route.toLatitude ?? null,
        toLongitude: route.toLongitude ?? null,
        fetchedAt: route.fetchedAt || null,
    };
};

const destinationFromOrder = (order) =>
    parseLatLng(order.latitude, order.longitude);

const pickupFromOrder = (order) =>
    parseLatLng(order.pickupLatitude, order.pickupLongitude);

const applyRouteToOrder = (order, routeResult) => {
    if (!routeResult?.ok) return null;

    order.deliveryRoute = {
        provider: routeResult.provider,
        distanceMeters: routeResult.distanceMeters,
        durationSeconds: routeResult.durationSeconds,
        coordinates: routeResult.coordinates,
        fromLatitude: routeResult.from.latitude,
        fromLongitude: routeResult.from.longitude,
        toLatitude: routeResult.to.latitude,
        toLongitude: routeResult.to.longitude,
        fetchedAt: routeResult.fetchedAt,
    };

    return formatRoute(order.deliveryRoute);
};

const buildTrackingPayload = (order, extra = {}) => {
    mergeLiveOntoOrder(order);
    const destination = destinationFromOrder(order);
    const pickup = pickupFromOrder(order);
    const rider = formatRiderLocation(order.riderLocation);
    const route = formatRoute(order.deliveryRoute);
    const fromForNav = rider || pickup;

    return {
        active: order.trackingActive === true,
        status: order.status,
        orderId: order._id,
        orderNumber: order.orderNumber,
        assignedRiderId: order.assignedRiderId || null,
        assignedRiderName: order.assignedRiderName || "",
        destination: destination
            ? {
                  ...destination,
                  address: order.deliveryAddress || "",
                  selectedArea: order.selectedArea || "",
              }
            : null,
        pickup: pickup
            ? {
                  ...pickup,
                  label: order.branchName || "Restaurant",
              }
            : null,
        riderLocation: rider,
        route,
        navigation: buildNavigationUrls(fromForNav, destination),
        map: {
            providerHint: "openstreetmap",
            tileNote:
                "Use OSM / Leaflet / react-native-maps with free tiles. Do not poll REST every second.",
        },
        socket: {
            path: "/socket.io",
            room: orderTrackingRoom(order._id),
            subscribeEvent: "delivery:tracking:subscribe",
            unsubscribeEvent: "delivery:tracking:unsubscribe",
            locationEvent: "delivery:location",
            updateEvent: "delivery:tracking",
            endedEvent: "delivery:tracking:ended",
            readyEvent: "socket:ready",
            subscribedEvent: "delivery:tracking:subscribed",
        },
        clientHints: {
            // Rider should emit every ~3s; server min accept is LOCATION_MIN_INTERVAL_MS
            recommendedEmitIntervalMs: LOCATION_MIN_INTERVAL_MS,
            serverMinIntervalMs: LOCATION_MIN_INTERVAL_MS,
            minMoveMeters: BROADCAST_MIN_DISTANCE_M,
            useSocketNotHttp: true,
            pollFallbackOnlyIfSocketDown: true,
            avoidHttpPollWhileSocketConnected: true,
        },
        trackingStartedAt: order.trackingStartedAt || null,
        trackingEndedAt: order.trackingEndedAt || null,
        ...extra,
    };
};

const shouldRefreshRoute = (state, from) => {
    if (!from) return false;
    if (!state.lastRouteAt) return true;

    const age = Date.now() - state.lastRouteAt;
    if (age >= ROUTE_REFRESH_MIN_INTERVAL_MS) return true;

    if (state.lastRouteFromLat == null || state.lastRouteFromLng == null) {
        return true;
    }

    const moved = distanceMeters(
        { latitude: state.lastRouteFromLat, longitude: state.lastRouteFromLng },
        from
    );

    return moved != null && moved >= ROUTE_REFRESH_MIN_DISTANCE_M;
};

const refreshRouteIfNeeded = async (order, from, state, { force = false } = {}) => {
    const destination = destinationFromOrder(order);
    if (!destination || !from) return { route: formatRoute(order.deliveryRoute), refreshed: false };

    if (!force && !shouldRefreshRoute(state, from)) {
        return { route: formatRoute(order.deliveryRoute), refreshed: false };
    }

    if (state.routeInFlight) {
        return { route: formatRoute(order.deliveryRoute), refreshed: false };
    }

    state.routeInFlight = true;
    try {
        const result = await fetchOsrmDrivingRoute(from, destination);
        if (!result.ok) {
            return {
                route: formatRoute(order.deliveryRoute),
                refreshed: false,
                routeError: result.message,
            };
        }

        const formatted = applyRouteToOrder(order, result);
        state.lastRouteAt = Date.now();
        state.lastRouteFromLat = from.latitude;
        state.lastRouteFromLng = from.longitude;
        state.latestRoute = order.deliveryRoute;

        return { route: formatted, refreshed: true };
    } finally {
        state.routeInFlight = false;
    }
};

/**
 * Called when rider accepts → out_for_delivery
 * Optional body lat/lng seeds first pin + route.
 */
const startDeliveryTracking = async (order, seedLocation = null) => {
    const branch = await Branch.findById(order.branchId)
        .select("latitude longitude name")
        .lean();

    const pickup = parseLatLng(branch?.latitude, branch?.longitude);
    if (pickup) {
        order.pickupLatitude = String(pickup.latitude);
        order.pickupLongitude = String(pickup.longitude);
    }

    const seed = parseLatLng(seedLocation?.latitude, seedLocation?.longitude);
    const now = new Date();

    order.trackingActive = true;
    order.trackingStartedAt = now;
    order.trackingEndedAt = null;

    if (seed) {
        order.riderLocation = {
            latitude: seed.latitude,
            longitude: seed.longitude,
            heading: toFiniteNumber(seedLocation?.heading),
            speed: toFiniteNumber(seedLocation?.speed),
            accuracy: toFiniteNumber(seedLocation?.accuracy),
            updatedAt: now,
        };
        rememberLocation(order._id, order.riderLocation);
    }

    const state = getState(order._id);
    state.lastAcceptAt = Date.now();
    if (seed) {
        state.lastLat = seed.latitude;
        state.lastLng = seed.longitude;
        state.lastDbAt = Date.now();
        state.lastBroadcastAt = Date.now();
    }

    const origin = seed || pickup;
    let routeError = null;
    if (origin) {
        const refreshed = await refreshRouteIfNeeded(order, origin, state, {
            force: true,
        });
        routeError = refreshed.routeError || null;
    }

    if (order.deliveryRoute?.coordinates?.length) {
        state.latestRoute = order.deliveryRoute;
    }

    await order.save();

    const tracking = buildTrackingPayload(order, {
        routeError,
        started: true,
    });

    emitDeliveryTracking({
        order,
        event: "delivery:tracking",
        payload: {
            type: "tracking_started",
            tracking,
        },
    });

    return tracking;
};

const stopDeliveryTracking = async (order) => {
    order.trackingActive = false;
    order.trackingEndedAt = new Date();
    await order.save();

    clearLiveState(order._id);

    const tracking = buildTrackingPayload(order, { ended: true });

    emitDeliveryTrackingEnded({
        order,
        payload: {
            type: "tracking_ended",
            tracking,
        },
    });

    return tracking;
};

/**
 * Throttled rider GPS update — Socket or REST.
 * Returns { success, throttled?, tracking?, message? }
 */
const updateRiderLocation = async ({
    order,
    latitude,
    longitude,
    heading = null,
    speed = null,
    accuracy = null,
    forceRouteRefresh = false,
}) => {
    if (order.status !== "out_for_delivery" || order.trackingActive !== true) {
        return {
            success: false,
            status: 400,
            message: "Tracking is only active while order is out_for_delivery",
        };
    }

    const point = parseLatLng(latitude, longitude);
    if (!point) {
        return {
            success: false,
            status: 400,
            message: "Valid latitude and longitude are required",
        };
    }

    const state = getState(order._id);
    const nowMs = Date.now();
    const sinceLast = nowMs - (state.lastAcceptAt || 0);

    if (sinceLast < LOCATION_MIN_INTERVAL_MS) {
        return {
            success: true,
            throttled: true,
            retryAfterMs: LOCATION_MIN_INTERVAL_MS - sinceLast,
            message: "Location update throttled",
            tracking: buildTrackingPayload(order),
        };
    }

    const prev =
        state.lastLat != null && state.lastLng != null
            ? { latitude: state.lastLat, longitude: state.lastLng }
            : formatRiderLocation(order.riderLocation);

    const moved = prev ? distanceMeters(prev, point) : null;
    const tinyMove =
        moved != null && moved < BROADCAST_MIN_DISTANCE_M && state.lastBroadcastAt;

    if (tinyMove && nowMs - state.lastBroadcastAt < LOCATION_MIN_INTERVAL_MS) {
        return {
            success: true,
            throttled: true,
            message: "Negligible movement — skipped",
            tracking: buildTrackingPayload(order),
        };
    }

    state.lastAcceptAt = nowMs;
    state.lastLat = point.latitude;
    state.lastLng = point.longitude;

    const now = new Date();
    order.riderLocation = {
        latitude: point.latitude,
        longitude: point.longitude,
        heading: toFiniteNumber(heading),
        speed: toFiniteNumber(speed),
        accuracy: toFiniteNumber(accuracy),
        updatedAt: now,
    };
    rememberLocation(order._id, order.riderLocation);

    const { route, refreshed, routeError } = await refreshRouteIfNeeded(
        order,
        point,
        state,
        { force: forceRouteRefresh === true }
    );

    const dbAge = nowMs - (state.lastDbAt || 0);
    const movedEnoughForDb =
        moved == null || moved >= DB_WRITE_MIN_DISTANCE_M || refreshed;
    const shouldWriteDb =
        refreshed ||
        !state.lastDbAt ||
        (dbAge >= DB_WRITE_MIN_INTERVAL_MS && movedEnoughForDb);

    if (shouldWriteDb) {
        await order.save();
        state.lastDbAt = nowMs;
    }

    const tracking = buildTrackingPayload(order, {
        route,
        routeError: routeError || null,
        routeRefreshed: refreshed === true,
        persisted: shouldWriteDb,
    });

    emitDeliveryTracking({
        order,
        event: "delivery:tracking",
        payload: {
            type: "location_update",
            tracking,
        },
    });

    state.lastBroadcastAt = nowMs;

    return {
        success: true,
        throttled: false,
        tracking,
    };
};

const assertCanViewTracking = ({ session, order }) => {
    if (!order) {
        return { error: { status: 404, message: "Order not found" } };
    }

    if (session.accountType === "customer") {
        if (String(session.customerId) !== String(order.customerId)) {
            return { error: { status: 403, message: "Not your order" } };
        }
        if (String(session.merchantId) !== String(order.merchantId)) {
            return { error: { status: 403, message: "Order merchant mismatch" } };
        }
        return {};
    }

    if (String(session.merchantId) !== String(order.merchantId)) {
        return { error: { status: 403, message: "Order merchant mismatch" } };
    }

    if (session.accountType === "owner") return {};

    if (session.accountType === "staff") {
        if (
            order.assignedRiderId &&
            String(session.staffId) !== String(order.assignedRiderId)
        ) {
            return {
                error: {
                    status: 403,
                    message: "Only the assigned rider can track this order",
                },
            };
        }
        return {};
    }

    return { error: { status: 403, message: "Unauthorized" } };
};

const assertCanPublishLocation = ({ session, order }) => {
    if (order.status !== "out_for_delivery" || order.trackingActive !== true) {
        return {
            error: {
                status: 400,
                message: "Tracking is only active while out_for_delivery",
            },
        };
    }

    if (session.accountType === "owner") return {};

    if (
        session.accountType === "staff" &&
        order.assignedRiderId &&
        String(session.staffId) === String(order.assignedRiderId)
    ) {
        return {};
    }

    return {
        error: {
            status: 403,
            message: "Only the assigned rider can publish location",
        },
    };
};

const handleTrackingSubscribe = async (session, data = {}) => {
    const orderId = data.orderId || data.id;
    if (!orderId) {
        return { success: false, message: "orderId is required" };
    }

    const order = await Order.findById(orderId);
    if (!order) {
        return { success: false, message: "Order not found" };
    }

    const access = assertCanViewTracking({ session, order });
    if (access.error) {
        return { success: false, message: access.error.message };
    }

    const room = orderTrackingRoom(order._id);

    return {
        success: true,
        room,
        join: room,
        tracking: buildTrackingPayload(order),
        _orderId: String(order._id),
    };
};

const handleRiderLocationSocket = async (session, data = {}) => {
    const orderId = data.orderId || data.id;
    if (!orderId) {
        return { success: false, message: "orderId is required" };
    }

    const order = await Order.findById(orderId);
    if (!order) {
        return { success: false, message: "Order not found" };
    }

    const access = assertCanPublishLocation({ session, order });
    if (access.error) {
        return { success: false, message: access.error.message };
    }

    return updateRiderLocation({
        order,
        latitude: data.latitude ?? data.lat,
        longitude: data.longitude ?? data.lng ?? data.lon,
        heading: data.heading,
        speed: data.speed,
        accuracy: data.accuracy,
        forceRouteRefresh: data.refreshRoute === true,
    });
};

export {
    LOCATION_MIN_INTERVAL_MS,
    buildTrackingPayload,
    startDeliveryTracking,
    stopDeliveryTracking,
    updateRiderLocation,
    assertCanViewTracking,
    assertCanPublishLocation,
    handleTrackingSubscribe,
    handleRiderLocationSocket,
    clearLiveState,
    orderTrackingRoom,
};

export default {
    buildTrackingPayload,
    startDeliveryTracking,
    stopDeliveryTracking,
    updateRiderLocation,
};
