const formatCustomerNotification = (notification) => ({
    id: notification._id,
    type: notification.type || "order_status",
    title: notification.title || "",
    message: notification.message || "",
    orderId: notification.orderId || null,
    orderNumber: notification.orderNumber || "",
    status: notification.status || "",
    action: notification.action || "",
    data: notification.data || {},
    isRead: notification.isRead === true,
    readAt: notification.readAt || null,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
});

export default formatCustomerNotification;
