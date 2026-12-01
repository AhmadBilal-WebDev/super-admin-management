import Customer from "../../models/restaurantModels/customer.js";
import OwnerNotification from "../../models/restaurantModels/ownerNotification.js";
import CustomerNotification from "../../models/restaurantModels/customerNotification.js";
import formatOrder from "./formatOrder.js";
import {
    emitOrderStatusToCustomer,
    emitOrderStatusToOwner,
    emitOrderToKitchen,
} from "../../socket/restaurantSocket.js";

const loadCustomerForOrder = async (order) => {
    if (!order?.customerId) return null;
    return Customer.findById(order.customerId).select(
        "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
    );
};

const notifyOrderConfirmed = async ({ order, note = "" }) => {
    const customer = await loadCustomerForOrder(order);
    const formattedOrder = formatOrder(order, customer);
    const assignedChefId = order.assignedChefId || null;
    const assignedChefName = order.assignedChefName || "";
    const assignedLabel = assignedChefName
        ? ` — assigned to ${assignedChefName}`
        : " — open kitchen queue";

    const [kitchenNotification, customerNotification] = await Promise.all([
        OwnerNotification.create({
            merchantId: order.merchantId,
            type: "order_update",
            title: assignedChefId
                ? "Order assigned to chef"
                : "Order sent to kitchen",
            message: `Order ${order.orderNumber} confirmed${assignedLabel} (${order.branchName || "branch"})`,
            orderId: order._id,
            orderNumber: order.orderNumber,
            branchId: order.branchId || null,
            branchName: order.branchName || "",
            data: {
                action: "confirmed",
                nextStep: "kitchen",
                order: formattedOrder,
                note,
                assignedChefId,
                assignedChefName,
            },
            isRead: false,
        }),
        CustomerNotification.create({
            merchantId: order.merchantId,
            customerId: order.customerId,
            type: "order_status",
            title: "Order accepted",
            message: `Your order ${order.orderNumber} has been accepted by the restaurant`,
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            action: "confirmed",
            data: { order: formattedOrder, note },
            isRead: false,
        }),
    ]);

    const kitchenPayload = {
        notificationId: kitchenNotification._id,
        action: "confirmed",
        title: assignedChefId
            ? "New order assigned to you"
            : kitchenNotification.title,
        message: assignedChefId
            ? `Order ${order.orderNumber} assigned to you — accept or reject`
            : kitchenNotification.message,
        type: "kitchen_order",
        orderId: order._id,
        orderNumber: order.orderNumber,
        branchId: order.branchId || null,
        branchName: order.branchName || "",
        status: order.status,
        assignedChefId,
        assignedChefName,
        order: formattedOrder,
        bell: { show: true, unreadIncrement: 1, sound: true },
        createdAt: kitchenNotification.createdAt,
    };

    emitOrderToKitchen({
        merchantId: order.merchantId,
        branchId: order.branchId,
        assignedChefId,
        payload: kitchenPayload,
    });

    emitOrderStatusToOwner({
        merchantId: order.merchantId,
        branchId: order.branchId,
        payload: {
            action: "confirmed",
            title: "Order confirmed",
            message: `Order ${order.orderNumber} confirmed${assignedLabel}`,
            type: "order_update",
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            assignedChefId,
            assignedChefName,
            order: formattedOrder,
            bell: { show: true, unreadIncrement: 0, sound: false },
        },
    });

    emitOrderStatusToCustomer({
        customerId: order.customerId,
        payload: {
            notificationId: customerNotification._id,
            action: "confirmed",
            title: "Order accepted",
            message: `Your order ${order.orderNumber} has been accepted by the restaurant`,
            type: "order_status",
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            order: formattedOrder,
            bell: { show: true, unreadIncrement: 1, sound: true },
            createdAt: customerNotification.createdAt,
        },
    });

    return { kitchenNotification, customerNotification, formattedOrder };
};

const notifyOrderRejected = async ({ order, reason = "" }) => {
    const customer = await loadCustomerForOrder(order);
    const formattedOrder = formatOrder(order, customer);

    const customerMessage = reason
        ? `Your order ${order.orderNumber} was rejected: ${reason}`
        : `Your order ${order.orderNumber} was rejected by the restaurant`;

    const [ownerNotification, customerNotification] = await Promise.all([
        OwnerNotification.create({
            merchantId: order.merchantId,
            type: "order_update",
            title: "Order rejected",
            message: `Order ${order.orderNumber} was rejected${reason ? `: ${reason}` : ""}`,
            orderId: order._id,
            orderNumber: order.orderNumber,
            branchId: order.branchId || null,
            branchName: order.branchName || "",
            data: {
                action: "rejected",
                order: formattedOrder,
                reason,
            },
            isRead: false,
        }),
        CustomerNotification.create({
            merchantId: order.merchantId,
            customerId: order.customerId,
            type: "order_status",
            title: "Order rejected",
            message: customerMessage,
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            action: "rejected",
            data: { order: formattedOrder, reason },
            isRead: false,
        }),
    ]);

    emitOrderStatusToOwner({
        merchantId: order.merchantId,
        branchId: order.branchId,
        payload: {
            notificationId: ownerNotification._id,
            action: "rejected",
            title: ownerNotification.title,
            message: ownerNotification.message,
            type: "order_update",
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            rejectReason: reason,
            order: formattedOrder,
            bell: { show: true, unreadIncrement: 1, sound: false },
            createdAt: ownerNotification.createdAt,
        },
    });

    emitOrderStatusToCustomer({
        customerId: order.customerId,
        payload: {
            notificationId: customerNotification._id,
            action: "rejected",
            title: "Order rejected",
            message: customerMessage,
            type: "order_status",
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            rejectReason: reason,
            order: formattedOrder,
            bell: { show: true, unreadIncrement: 1, sound: true },
            createdAt: customerNotification.createdAt,
        },
    });

    return { ownerNotification, customerNotification, formattedOrder };
};

export { notifyOrderConfirmed, notifyOrderRejected };
