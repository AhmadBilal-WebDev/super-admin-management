import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import Merchant from "../models/superadminModels/bussiness/merchant.js";
import Staff from "../models/restaurantModels/staff.js";
import Customer from "../models/restaurantModels/customer.js";
import RevokedOwnerToken from "../models/restaurantModels/revokedOwnerToken.js";
import { getOwnerTokenKey } from "../utils/tenantUtils/ownerAuthToken.js";
import { hasRestaurantSidebarPath } from "../utils/restaurantUtils/hasSidebarButton.js";

const canAccessKitchen = (session) => {
    if (!session) return false;
    if (session.accountType === "owner") return true;
    if (session.canAccessKitchen === true) return true;
    if (/chef|cook|kitchen/i.test(session.roleName || "")) return true;
    return hasRestaurantSidebarPath(
        { allowedSidebar: session.allowedSidebar || [], accountType: "staff" },
        "operations",
        "kitchendisplay"
    );
};

const canAccessDelivery = (session) => {
    if (!session) return false;
    if (session.accountType === "owner") return true;
    if (session.canAccessDelivery === true) return true;
    if (/rider|delivery|driver|courier/i.test(session.roleName || "")) {
        return true;
    }
    const account = {
        allowedSidebar: session.allowedSidebar || [],
        accountType: "staff",
    };
    return (
        hasRestaurantSidebarPath(account, "operations", "opsdelivery") ||
        hasRestaurantSidebarPath(account, "delivery") ||
        hasRestaurantSidebarPath(account, "delivery", "deliveryriders")
    );
};

let io = null;

const merchantRoom = (merchantId) => `merchant:${String(merchantId)}`;
const branchRoom = (merchantId, branchId) =>
    `merchant:${String(merchantId)}:branch:${String(branchId)}`;
const kitchenRoom = (merchantId) => `merchant:${String(merchantId)}:kitchen`;
const kitchenBranchRoom = (merchantId, branchId) =>
    `merchant:${String(merchantId)}:branch:${String(branchId)}:kitchen`;
const deliveryRoom = (merchantId) => `merchant:${String(merchantId)}:delivery`;
const deliveryBranchRoom = (merchantId, branchId) =>
    `merchant:${String(merchantId)}:branch:${String(branchId)}:delivery`;
const staffRoom = (staffId) => `staff:${String(staffId)}`;
const customerRoom = (customerId) => `customer:${String(customerId)}`;
const orderTrackingRoom = (orderId) => `order:${String(orderId)}:tracking`;

const stripBearer = (value) =>
    String(value || "")
        .replace(/^Bearer\s+/i, "")
        .trim();

const getTokenFromHandshake = (socket) => {
    const auth = socket.handshake?.auth || {};
    const query = socket.handshake?.query || {};
    const headers = socket.handshake?.headers || {};

    const candidates = [
        auth.token,
        auth.accessToken,
        auth.access_token,
        auth.authorization,
        headers.authorization,
        headers.Authorization,
        query.token,
        query.accessToken,
        query.access_token,
    ];

    for (const candidate of candidates) {
        const token = stripBearer(candidate);
        if (token) return token;
    }

    return "";
};

const trackingSocketContract = {
    path: "/socket.io",
    readyEvent: "socket:ready",
    subscribeEvent: "delivery:tracking:subscribe",
    subscribedEvent: "delivery:tracking:subscribed",
    unsubscribeEvent: "delivery:tracking:unsubscribe",
    locationEvent: "delivery:location",
    updateEvent: "delivery:tracking",
    endedEvent: "delivery:tracking:ended",
    recommendedEmitIntervalMs: 3000,
};

const authenticateSocket = async (socket) => {
    const token = getTokenFromHandshake(socket);
    if (!token) {
        throw new Error("Unauthorized. Token required");
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        const isExpired = error?.name === "TokenExpiredError";
        throw new Error(
            isExpired
                ? "Session expired. Please login again"
                : "Unauthorized. Invalid or expired token"
        );
    }

    const accountType = decoded.accountType || "owner";

    // Customer app / website
    if (accountType === "customer") {
        const customer = await Customer.findById(
            decoded.id || decoded.customerId
        );

        if (!customer || customer.isActive === false) {
            throw new Error("Unauthorized. Customer not found");
        }

        if ((customer.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
            throw new Error("Session expired. Please login again");
        }

        if (customer.isVerified !== true) {
            throw new Error("Please verify your email OTP first");
        }

        const merchant = await Merchant.findById(customer.merchantId).select(
            "-password -otp"
        );

        if (!merchant || merchant.isActive === false) {
            throw new Error("Restaurant is inactive");
        }

        return {
            accountType: "customer",
            merchantId: merchant._id,
            actorId: customer._id,
            customerId: customer._id,
            accessAllBranches: false,
            branchIds: customer.branchId ? [customer.branchId] : [],
        };
    }

    if (!["owner", "staff"].includes(accountType)) {
        throw new Error("Unauthorized. Invalid account type");
    }

    const isRevoked = await RevokedOwnerToken.exists({
        jti: getOwnerTokenKey(token, decoded),
    });

    if (isRevoked) {
        throw new Error("Unauthorized. Token is logged out. Please login again");
    }

    if (accountType === "staff") {
        const staff = await Staff.findById(decoded.id || decoded.staffId).select(
            "-password -otp"
        );

        if (!staff || staff.isActive === false) {
            throw new Error("Unauthorized. Staff not found or inactive");
        }

        if (decoded.tokenVersion !== (staff.tokenVersion || 0)) {
            throw new Error("Unauthorized. Token is no longer valid");
        }

        const merchant = await Merchant.findById(staff.merchantId).select(
            "-password -otp"
        );

        if (!merchant || merchant.isActive === false) {
            throw new Error("Merchant account is inactive");
        }

        const allowedSidebar = Array.isArray(staff.allowedSidebar)
            ? staff.allowedSidebar
            : [];

        const session = {
            accountType: "staff",
            merchantId: merchant._id,
            actorId: staff._id,
            staffId: staff._id,
            accessAllBranches: staff.accessAllBranches === true,
            branchIds: Array.isArray(staff.branchIds) ? staff.branchIds : [],
            roleName: staff.roleName || "",
            allowedSidebar,
        };

        session.canAccessKitchen = canAccessKitchen(session);
        session.canAccessDelivery = canAccessDelivery(session);

        return session;
    }

    const merchant = await Merchant.findById(
        decoded.id || decoded.merchantId
    ).select("-password -otp");

    if (!merchant || merchant.isActive === false) {
        throw new Error("Unauthorized. Owner not found or inactive");
    }

    if (decoded.tokenVersion !== (merchant.tokenVersion || 0)) {
        throw new Error("Unauthorized. Token is no longer valid");
    }

    return {
        accountType: "owner",
        merchantId: merchant._id,
        actorId: merchant._id,
        accessAllBranches: true,
        branchIds: [],
        roleName: "owner",
        allowedSidebar: [],
        canAccessKitchen: true,
        canAccessDelivery: true,
    };
};

const initRestaurantSocket = (httpServer) => {
    io = new Server(httpServer, {
        cors: {
            origin: true,
            credentials: true,
            methods: ["GET", "POST"],
        },
        transports: ["websocket", "polling"],
        path: "/socket.io",
    });

    io.use(async (socket, next) => {
        try {
            const session = await authenticateSocket(socket);
            socket.data.session = session;
            next();
        } catch (error) {
            next(new Error(error.message || "Unauthorized"));
        }
    });

    io.on("connection", (socket) => {
        const session = socket.data.session;

        const bindDeliveryTrackingHandlers = () => {
            socket.on("delivery:tracking:subscribe", async (data, ack) => {
                try {
                    const {
                        handleTrackingSubscribe,
                    } = await import(
                        "../utils/restaurantUtils/deliveryTracking.js"
                    );
                    const result = await handleTrackingSubscribe(session, data);
                    if (result.success && result.join) {
                        socket.join(result.join);
                    }
                    const response = {
                        success: result.success,
                        message: result.message,
                        room: result.room,
                        tracking: result.tracking,
                        socket: trackingSocketContract,
                    };
                    socket.emit("delivery:tracking:subscribed", response);
                    // Immediate snapshot so map does not wait for next rider ping
                    if (result.success && result.tracking) {
                        socket.emit("delivery:tracking", {
                            type: "tracking_snapshot",
                            orderId: result._orderId || data?.orderId || data?.id,
                            tracking: result.tracking,
                            emittedAt: new Date().toISOString(),
                        });
                    }
                    if (typeof ack === "function") ack(response);
                } catch (error) {
                    const response = {
                        success: false,
                        message: error.message || "Failed to subscribe tracking",
                    };
                    socket.emit("delivery:tracking:subscribed", response);
                    if (typeof ack === "function") ack(response);
                }
            });

            socket.on("delivery:tracking:unsubscribe", (data, ack) => {
                const orderId = data?.orderId || data?.id;
                if (orderId) {
                    socket.leave(orderTrackingRoom(orderId));
                }
                const response = { success: true, orderId: orderId || null };
                socket.emit("delivery:tracking:unsubscribed", response);
                if (typeof ack === "function") ack(response);
            });

            socket.on("delivery:location", async (data, ack) => {
                try {
                    if (
                        session.accountType !== "staff" &&
                        session.accountType !== "owner"
                    ) {
                        const response = {
                            success: false,
                            message: "Only rider/owner can publish location",
                        };
                        if (typeof ack === "function") ack(response);
                        return;
                    }

                    const {
                        handleRiderLocationSocket,
                    } = await import(
                        "../utils/restaurantUtils/deliveryTracking.js"
                    );
                    const result = await handleRiderLocationSocket(
                        session,
                        data
                    );
                    // Ack includes tracking; live clients also get delivery:tracking emit
                    if (typeof ack === "function") ack(result);
                } catch (error) {
                    const response = {
                        success: false,
                        message: error.message || "Failed to update location",
                    };
                    if (typeof ack === "function") ack(response);
                }
            });
        };

        if (session.accountType === "customer") {
            const room = customerRoom(session.customerId);
            socket.join(room);
            bindDeliveryTrackingHandlers();
            socket.emit("socket:ready", {
                success: true,
                accountType: "customer",
                customerId: session.customerId,
                merchantId: session.merchantId,
                room,
                tracking: trackingSocketContract,
            });
            return;
        }

        // Owner / staff dashboard
        const room = merchantRoom(session.merchantId);
        socket.join(room);

        // Personal staff room — only assigned chef/rider notifications
        if (session.accountType === "staff" && session.staffId) {
            socket.join(staffRoom(session.staffId));
        }

        // Open kitchen/delivery rooms ONLY if permission/role allows
        const kitchenAllowed = canAccessKitchen(session);
        const deliveryAllowed = canAccessDelivery(session);

        if (kitchenAllowed) {
            socket.join(kitchenRoom(session.merchantId));
        }
        if (deliveryAllowed) {
            socket.join(deliveryRoom(session.merchantId));
        }

        if (
            session.accountType === "staff" &&
            session.accessAllBranches !== true &&
            Array.isArray(session.branchIds)
        ) {
            session.branchIds.forEach((id) => {
                socket.join(branchRoom(session.merchantId, id));
                if (kitchenAllowed) {
                    socket.join(kitchenBranchRoom(session.merchantId, id));
                }
                if (deliveryAllowed) {
                    socket.join(deliveryBranchRoom(session.merchantId, id));
                }
            });
        }

        bindDeliveryTrackingHandlers();

        socket.emit("socket:ready", {
            success: true,
            accountType: session.accountType,
            merchantId: session.merchantId,
            staffId: session.staffId || null,
            room,
            canAccessKitchen: kitchenAllowed,
            canAccessDelivery: deliveryAllowed,
            kitchenRoom: kitchenAllowed
                ? kitchenRoom(session.merchantId)
                : null,
            deliveryRoom: deliveryAllowed
                ? deliveryRoom(session.merchantId)
                : null,
            staffRoom: session.staffId ? staffRoom(session.staffId) : null,
            tracking: trackingSocketContract,
        });

        socket.on("notifications:subscribe", () => {
            socket.join(room);
            socket.emit("notifications:subscribed", { room });
        });

        socket.on("kitchen:subscribe", () => {
            if (!canAccessKitchen(session)) {
                socket.emit("kitchen:subscribed", {
                    success: false,
                    message: "No kitchen permission",
                });
                return;
            }
            socket.join(kitchenRoom(session.merchantId));
            if (session.staffId) {
                socket.join(staffRoom(session.staffId));
            }
            socket.emit("kitchen:subscribed", {
                success: true,
                room: kitchenRoom(session.merchantId),
                staffRoom: session.staffId ? staffRoom(session.staffId) : null,
            });
        });

        socket.on("delivery:subscribe", () => {
            if (!canAccessDelivery(session)) {
                socket.emit("delivery:subscribed", {
                    success: false,
                    message: "No delivery permission",
                });
                return;
            }
            socket.join(deliveryRoom(session.merchantId));
            if (session.staffId) {
                socket.join(staffRoom(session.staffId));
            }
            socket.emit("delivery:subscribed", {
                success: true,
                room: deliveryRoom(session.merchantId),
                staffRoom: session.staffId ? staffRoom(session.staffId) : null,
            });
        });

        socket.on("disconnect", () => {
            // no-op
        });
    });

    return io;
};

const getIO = () => io;

const emitToMerchant = (merchantId, event, payload, branchId = null) => {
    if (!io || !merchantId) return;

    const eventPayload = {
        ...payload,
        emittedAt: new Date().toISOString(),
    };

    io.to(merchantRoom(merchantId)).emit(event, eventPayload);

    if (branchId) {
        io.to(branchRoom(merchantId, branchId)).emit(event, eventPayload);
    }
};

const emitNewOrderToOwner = ({ merchantId, branchId, payload }) => {
    emitToMerchant(merchantId, "order:new", { type: "new_order", ...payload }, branchId);
    emitToMerchant(
        merchantId,
        "notification:new",
        { type: "new_order", ...payload },
        branchId
    );
};

const emitOrderStatusToOwner = ({ merchantId, branchId, payload }) => {
    emitToMerchant(
        merchantId,
        "order:updated",
        { type: "order_update", ...payload },
        branchId
    );
    emitToMerchant(
        merchantId,
        "notification:new",
        { type: "order_update", ...payload },
        branchId
    );
};

/**
 * Kitchen realtime:
 * - If assignedChefId → ONLY that chef gets order:kitchen + bell sound
 * - Else → all kitchen room (current behavior)
 * Owner dashboard still gets separate order:updated via emitOrderStatusToOwner.
 */
const emitOrderToKitchen = ({
    merchantId,
    branchId,
    assignedChefId = null,
    payload,
}) => {
    if (!io || !merchantId) return;

    const eventPayload = {
        type: "kitchen_order",
        assignedChefId: assignedChefId || null,
        ...payload,
        emittedAt: new Date().toISOString(),
    };

    if (assignedChefId) {
        const room = staffRoom(assignedChefId);
        io.to(room).emit("order:kitchen", eventPayload);
        io.to(room).emit("notification:new", eventPayload);
        return;
    }

    io.to(kitchenRoom(merchantId)).emit("order:kitchen", eventPayload);
    io.to(kitchenRoom(merchantId)).emit("notification:new", eventPayload);

    if (branchId) {
        io.to(kitchenBranchRoom(merchantId, branchId)).emit(
            "order:kitchen",
            eventPayload
        );
        io.to(kitchenBranchRoom(merchantId, branchId)).emit(
            "notification:new",
            eventPayload
        );
    }
};

/**
 * Delivery realtime:
 * - If assignedRiderId → ONLY that rider gets order:delivery + bell sound
 * - Else → all delivery room
 */
const emitOrderToDelivery = ({
    merchantId,
    branchId,
    assignedRiderId = null,
    payload,
}) => {
    if (!io || !merchantId) return;

    const eventPayload = {
        type: "delivery_order",
        assignedRiderId: assignedRiderId || null,
        ...payload,
        emittedAt: new Date().toISOString(),
    };

    if (assignedRiderId) {
        const room = staffRoom(assignedRiderId);
        io.to(room).emit("order:delivery", eventPayload);
        io.to(room).emit("notification:new", eventPayload);
        return;
    }

    io.to(deliveryRoom(merchantId)).emit("order:delivery", eventPayload);
    io.to(deliveryRoom(merchantId)).emit("notification:new", eventPayload);

    if (branchId) {
        io.to(deliveryBranchRoom(merchantId, branchId)).emit(
            "order:delivery",
            eventPayload
        );
        io.to(deliveryBranchRoom(merchantId, branchId)).emit(
            "notification:new",
            eventPayload
        );
    }
};

const emitOrderStatusToCustomer = ({ customerId, payload }) => {
    if (!io || !customerId) return;

    const eventPayload = {
        ...payload,
        emittedAt: new Date().toISOString(),
    };

    io.to(customerRoom(customerId)).emit("order:status", eventPayload);
    io.to(customerRoom(customerId)).emit("notification:new", eventPayload);
};

/**
 * Live delivery map updates — order room + customer + assigned rider.
 * Lightweight: no bell / notification spam.
 */
const emitDeliveryTracking = ({ order, event = "delivery:tracking", payload }) => {
    if (!io || !order?._id) return;

    const eventPayload = {
        ...payload,
        orderId: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        emittedAt: new Date().toISOString(),
    };

    io.to(orderTrackingRoom(order._id)).emit(event, eventPayload);

    if (order.customerId) {
        io.to(customerRoom(order.customerId)).emit(event, eventPayload);
    }

    if (order.assignedRiderId) {
        io.to(staffRoom(order.assignedRiderId)).emit(event, eventPayload);
    }
};

const emitDeliveryTrackingEnded = ({ order, payload }) => {
    emitDeliveryTracking({
        order,
        event: "delivery:tracking:ended",
        payload,
    });
};

export {
    initRestaurantSocket,
    getIO,
    emitNewOrderToOwner,
    emitOrderStatusToOwner,
    emitOrderToKitchen,
    emitOrderToDelivery,
    emitOrderStatusToCustomer,
    emitDeliveryTracking,
    emitDeliveryTrackingEnded,
    merchantRoom,
    branchRoom,
    kitchenRoom,
    kitchenBranchRoom,
    deliveryRoom,
    deliveryBranchRoom,
    staffRoom,
    customerRoom,
    orderTrackingRoom,
};

export default initRestaurantSocket;
