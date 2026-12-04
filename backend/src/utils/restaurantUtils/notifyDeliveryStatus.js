import Customer from "../../models/restaurantModels/customer.js";
import OwnerNotification from "../../models/restaurantModels/ownerNotification.js";
import CustomerNotification from "../../models/restaurantModels/customerNotification.js";
import formatOrder from "./formatOrder.js";
import {
    emitOrderStatusToCustomer,
    emitOrderStatusToOwner,
    emitOrderToDelivery,
} from "../../socket/restaurantSocket.js";

/**
 * ready → delivery_assigned → out_for_delivery → delivered
 */
const STATUS_COPY = {
    delivery_assigned: {
        action: "delivery_assigned",
        ownerTitle: "Order sent to delivery",
        ownerMessage: (n, extra) =>
            extra.assignedRiderName
                ? `Order ${n} assigned to rider ${extra.assignedRiderName}`
                : `Order ${n} sent to open delivery zone`,
        customerTitle: "Rider assignment",
        customerMessage: (n) =>
            `Your order ${n} is ready and assigned for delivery`,
        nextStep: "out_for_delivery",
        soundOwner: true,
        soundCustomer: true,
        soundDelivery: true,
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
        soundDelivery: true,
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
        soundDelivery: true,
    },
    awaiting_delivery: {
        action: "rider_rejected",
        ownerTitle: "Rider rejected order",
        ownerMessage: (n, extra) =>
            `Rider rejected order ${n}${extra.reason ? `: ${extra.reason}` : ""} — re-assign rider`,
        customerTitle: "Finding another rider",
        customerMessage: (n) =>
            `Your order ${n} is ready. Finding another rider`,
        nextStep: "delivery_assign",
        soundOwner: true,
        soundCustomer: false,
        soundDelivery: true,
    },
};

const loadCustomerForOrder = async (order) => {
    if (!order?.customerId) return null;
    return Customer.findById(order.customerId).select(
        "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
    );
};

const notifyDeliveryStatusChange = async ({
    order,
    note = "",
    extra = {},
}) => {
    const copy = STATUS_COPY[order.status];
    if (!copy) return null;

    const customer = await loadCustomerForOrder(order);
    const formattedOrder = formatOrder(order, customer);
    const orderNumber = order.orderNumber;
    const ownerMessage = copy.ownerMessage(orderNumber, {
        assignedRiderName: order.assignedRiderName,
        ...extra,
    });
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
                assignedRiderId: order.assignedRiderId || null,
                assignedRiderName: order.assignedRiderName || "",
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
        assignedRiderId: order.assignedRiderId || null,
        assignedRiderName: order.assignedRiderName || "",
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

    emitOrderToDelivery({
        merchantId: order.merchantId,
        branchId: order.branchId,
        assignedRiderId: order.assignedRiderId || null,
        payload: {
            ...shared,
            notificationId: ownerNotification._id,
            title:
                order.assignedRiderId && order.status === "delivery_assigned"
                    ? "New delivery assigned to you"
                    : copy.ownerTitle,
            message:
                order.assignedRiderId && order.status === "delivery_assigned"
                    ? `Order ${orderNumber} assigned to you — accept or reject`
                    : ownerMessage,
            type: "delivery_order",
            bell: {
                show: true,
                unreadIncrement: 1,
                sound: copy.soundDelivery,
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

export default notifyDeliveryStatusChange;
