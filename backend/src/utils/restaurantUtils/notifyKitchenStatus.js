import Customer from "../../models/restaurantModels/customer.js";
import OwnerNotification from "../../models/restaurantModels/ownerNotification.js";
import CustomerNotification from "../../models/restaurantModels/customerNotification.js";
import formatOrder from "./formatOrder.js";
import {
    emitOrderStatusToCustomer,
    emitOrderStatusToOwner,
    emitOrderToKitchen,
} from "../../socket/restaurantSocket.js";

/**
 * Flow:
 * confirmed (kitchen waiting)
 * → kitchen_accepted (chef accepted + ETA)
 * → preparing
 * → packing
 * → ready
 * → out_for_delivery
 * → delivered
 */
const STATUS_COPY = {
    kitchen_accepted: {
        action: "kitchen_accepted",
        ownerTitle: "Chef accepted order",
        ownerMessage: (n, extra) =>
            `Chef accepted order ${n}. Prepare starts in ${extra.prepareStartsInMinutes ?? 0} min`,
        customerTitle: "Kitchen accepted your order",
        customerMessage: (n, extra) =>
            `Kitchen accepted order ${n}. Preparation will start in about ${extra.prepareStartsInMinutes ?? 0} minutes`,
        nextStep: "preparing",
        soundOwner: true,
        soundCustomer: true,
    },
    preparing: {
        action: "preparing_started",
        ownerTitle: "Preparing started",
        ownerMessage: (n) => `Order ${n} preparation started`,
        customerTitle: "Order is preparing",
        customerMessage: (n) =>
            `Your order ${n} is now being prepared in the kitchen`,
        nextStep: "packing",
        soundOwner: true,
        soundCustomer: true,
    },
    packing: {
        action: "moved_to_packing",
        ownerTitle: "Order moved to packing",
        ownerMessage: (n) => `Order ${n} moved to packing`,
        customerTitle: "Order is being packed",
        customerMessage: (n) => `Your order ${n} is being packed`,
        nextStep: "ready",
        soundOwner: true,
        soundCustomer: true,
    },
    ready: {
        action: "order_ready",
        ownerTitle: "Order ready",
        ownerMessage: (n) => `Order ${n} is ready for delivery`,
        customerTitle: "Order is ready",
        customerMessage: (n) => `Your order ${n} is ready`,
        nextStep: "out_for_delivery",
        soundOwner: true,
        soundCustomer: true,
    },
    out_for_delivery: {
        action: "out_for_delivery",
        ownerTitle: "Order out for delivery",
        ownerMessage: (n) => `Order ${n} is out for delivery`,
        customerTitle: "Order is on the way",
        customerMessage: (n) => `Your order ${n} is out for delivery`,
        nextStep: "delivered",
        soundOwner: true,
        soundCustomer: true,
    },
    delivered: {
        action: "delivered",
        ownerTitle: "Order delivered",
        ownerMessage: (n) => `Order ${n} has been delivered`,
        customerTitle: "Order delivered",
        customerMessage: (n) => `Your order ${n} has been delivered`,
        nextStep: "completed",
        soundOwner: true,
        soundCustomer: true,
    },
    rejected: {
        action: "kitchen_rejected",
        ownerTitle: "Kitchen rejected order",
        ownerMessage: (n, extra) =>
            `Kitchen rejected order ${n}${extra.reason ? `: ${extra.reason}` : ""}`,
        customerTitle: "Order rejected by kitchen",
        customerMessage: (n, extra) =>
            extra.reason
                ? `Your order ${n} was rejected by kitchen: ${extra.reason}`
                : `Your order ${n} was rejected by kitchen`,
        nextStep: "none",
        soundOwner: true,
        soundCustomer: true,
    },
};

const loadCustomerForOrder = async (order) => {
    if (!order?.customerId) return null;
    return Customer.findById(order.customerId).select(
        "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
    );
};

const notifyKitchenStatusChange = async ({
    order,
    note = "",
    extra = {},
}) => {
    const copy = STATUS_COPY[order.status];
    if (!copy) return null;

    const customer = await loadCustomerForOrder(order);
    const formattedOrder = formatOrder(order, customer);
    const orderNumber = order.orderNumber;
    const ownerMessage = copy.ownerMessage(orderNumber, extra);
    const customerMessage = copy.customerMessage(orderNumber, extra);

    const [ownerNotification, customerNotification] = await Promise.all([
        OwnerNotification.create({
            merchantId: order.merchantId,
            type: "order_update",
            title: copy.ownerTitle,
            message: ownerMessage,
            orderId: order._id,
            orderNumber,
            branchId: order.branchId || null,
            branchName: order.branchName || "",
            data: {
                action: copy.action,
                status: order.status,
                nextStep: copy.nextStep,
                order: formattedOrder,
                note,
                ...extra,
            },
            isRead: false,
        }),
        CustomerNotification.create({
            merchantId: order.merchantId,
            customerId: order.customerId,
            type: "order_status",
            title: copy.customerTitle,
            message: customerMessage,
            orderId: order._id,
            orderNumber,
            status: order.status,
            action: copy.action,
            data: {
                order: formattedOrder,
                nextStep: copy.nextStep,
                note,
                ...extra,
            },
            isRead: false,
        }),
    ]);

    const shared = {
        action: copy.action,
        status: order.status,
        nextStep: copy.nextStep,
        orderId: order._id,
        orderNumber,
        branchId: order.branchId || null,
        branchName: order.branchName || "",
        order: formattedOrder,
        note,
        ...extra,
    };

    emitOrderStatusToOwner({
        merchantId: order.merchantId,
        branchId: order.branchId,
        payload: {
            ...shared,
            notificationId: ownerNotification._id,
            title: copy.ownerTitle,
            message: ownerMessage,
            type: "order_update",
            bell: {
                show: true,
                unreadIncrement: 1,
                sound: copy.soundOwner,
            },
            createdAt: ownerNotification.createdAt,
        },
    });

    emitOrderToKitchen({
        merchantId: order.merchantId,
        branchId: order.branchId,
        assignedChefId: order.assignedChefId || null,
        payload: {
            ...shared,
            notificationId: ownerNotification._id,
            title: copy.ownerTitle,
            message: ownerMessage,
            type: "kitchen_order_update",
            assignedChefId: order.assignedChefId || null,
            assignedChefName: order.assignedChefName || "",
            bell: {
                show: true,
                unreadIncrement: 1,
                sound: copy.soundOwner,
            },
            createdAt: ownerNotification.createdAt,
        },
    });

    emitOrderStatusToCustomer({
        customerId: order.customerId,
        payload: {
            ...shared,
            notificationId: customerNotification._id,
            title: copy.customerTitle,
            message: customerMessage,
            type: "order_status",
            bell: {
                show: true,
                unreadIncrement: 1,
                sound: copy.soundCustomer,
            },
            createdAt: customerNotification.createdAt,
        },
    });

    return { ownerNotification, customerNotification, formattedOrder };
};

export default notifyKitchenStatusChange;
