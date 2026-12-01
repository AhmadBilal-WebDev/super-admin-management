import mongoose from "mongoose";

const customerNotificationSchema = new mongoose.Schema(
    {
        merchantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "merchant",
            required: true,
            index: true,
        },
        customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "customer",
            required: true,
            index: true,
        },
        type: {
            type: String,
            enum: ["order_status", "system"],
            default: "order_status",
            index: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
        },
        message: {
            type: String,
            required: true,
            trim: true,
        },
        orderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantorder",
            default: null,
            index: true,
        },
        orderNumber: {
            type: String,
            default: "",
            trim: true,
        },
        status: {
            type: String,
            default: "",
            trim: true,
        },
        action: {
            type: String,
            default: "",
            trim: true,
        },
        data: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },
        isRead: {
            type: Boolean,
            default: false,
            index: true,
        },
        readAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true }
);

customerNotificationSchema.index({ customerId: 1, createdAt: -1 });
customerNotificationSchema.index({ customerId: 1, isRead: 1, createdAt: -1 });

const CustomerNotification = mongoose.model(
    "customerNotification",
    customerNotificationSchema
);

export default CustomerNotification;
