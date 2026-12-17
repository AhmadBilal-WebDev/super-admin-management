import mongoose from "mongoose";

const orderAddonSchema = new mongoose.Schema(
    {
        addonId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
        },
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1, default: 1 },
        lineTotal: { type: Number, required: true, min: 0 },
    },
    { _id: false }
);

const orderExtraSchema = new mongoose.Schema(
    {
        extraId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
        },
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1, default: 1 },
        lineTotal: { type: Number, required: true, min: 0 },
    },
    { _id: false }
);

const orderItemSchema = new mongoose.Schema(
    {
        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantproduct",
            required: true,
        },
        categoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantcategory",
            default: null,
        },
        name: { type: String, required: true, trim: true },
        sku: { type: String, default: "", trim: true },
        image: { type: String, default: "", trim: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 0 },
        basePrice: { type: Number, required: true, min: 0 },
        discountPrice: { type: Number, default: null, min: 0 },
        tax: { type: Number, default: 0, min: 0 },
        variant: {
            variantId: {
                type: mongoose.Schema.Types.ObjectId,
                default: null,
            },
            name: { type: String, default: "", trim: true },
            size: { type: String, default: "", trim: true },
            portion: { type: String, default: "", trim: true },
            price: { type: Number, default: null, min: 0 },
        },
        addons: {
            type: [orderAddonSchema],
            default: [],
        },
        extras: {
            type: [orderExtraSchema],
            default: [],
        },
        notes: { type: String, default: "", trim: true, maxlength: 500 },
        lineSubtotal: { type: Number, required: true, min: 0 },
        lineTax: { type: Number, default: 0, min: 0 },
        lineTotal: { type: Number, required: true, min: 0 },
    },
    { _id: true }
);

const orderSchema = new mongoose.Schema(
    {
        merchantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "merchant",
            required: true,
            index: true,
        },
        bussinessId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "bussiness",
            required: true,
            index: true,
        },
        customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "customer",
            required: true,
            index: true,
        },
        orderNumber: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
            index: true,
        },
        branchId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "branch",
            required: true,
            index: true,
        },
        branchName: {
            type: String,
            required: true,
            trim: true,
        },
        orderMode: {
            type: String,
            enum: ["delivery", "pickup", "dine_in"],
            required: true,
            index: true,
        },
        selectedArea: {
            type: String,
            default: "",
            trim: true,
        },
        // Customer location for this order (not stored permanently on profile)
        latitude: {
            type: String,
            required: true,
            trim: true,
        },
        longitude: {
            type: String,
            required: true,
            trim: true,
        },
        deliveryAddress: {
            type: String,
            default: "",
            trim: true,
            maxlength: 500,
        },
        customerSnapshot: {
            name: { type: String, default: "", trim: true },
            email: { type: String, default: "", trim: true },
            gender: { type: String, default: "", trim: true },
            countryCode: { type: String, default: "", trim: true },
            contactNumber: { type: String, default: "", trim: true },
            profilePitcher: { type: String, default: "", trim: true },
            branchId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "branch",
                default: null,
            },
        },
        items: {
            type: [orderItemSchema],
            required: true,
            validate: {
                validator: (value) => Array.isArray(value) && value.length > 0,
                message: "Order must have at least one item",
            },
        },
        itemsCount: {
            type: Number,
            default: 0,
            min: 0,
        },
        subtotal: {
            type: Number,
            required: true,
            min: 0,
        },
        taxTotal: {
            type: Number,
            default: 0,
            min: 0,
        },
        deliveryFee: {
            type: Number,
            default: 0,
            min: 0,
        },
        discountTotal: {
            type: Number,
            default: 0,
            min: 0,
        },
        grandTotal: {
            type: Number,
            required: true,
            min: 0,
        },
        currency: {
            type: String,
            default: "PKR",
            uppercase: true,
            trim: true,
        },
        notes: {
            type: String,
            default: "",
            trim: true,
            maxlength: 1000,
        },
        // online = pay first | cod = pay on delivery/pickup
        paymentType: {
            type: String,
            enum: ["online", "cod", ""],
            default: "",
            trim: true,
            lowercase: true,
        },
        // Depends on paymentType:
        // online → jazzcash | easypaisa | card | wallet
        // cod → cash | card_swipe | other
        paymentMethod: {
            type: String,
            enum: [
                "jazzcash",
                "easypaisa",
                "card",
                "wallet",
                "cash",
                "card_swipe",
                "other",
                // legacy
                "cod",
            ],
            default: "cash",
            trim: true,
            lowercase: true,
        },
        paymentStatus: {
            type: String,
            enum: ["pending", "paid", "failed", "refunded"],
            default: "pending",
            index: true,
        },
        status: {
            type: String,
            enum: [
                "pending",
                "confirmed",
                "kitchen_accepted",
                "preparing",
                "packing",
                "ready",
                "awaiting_delivery",
                "delivery_assigned",
                "out_for_delivery",
                "delivered",
                "completed",
                "cancelled",
                "rejected",
            ],
            default: "pending",
            index: true,
        },
        statusHistory: [
            {
                status: { type: String, required: true },
                note: { type: String, default: "", trim: true },
                at: { type: Date, default: Date.now },
            },
        ],
        // Owner/admin confirms → kitchen waiting queue
        confirmedAt: {
            type: Date,
            default: null,
        },
        kitchenReceivedAt: {
            type: Date,
            default: null,
        },
        // Optional: assign to a specific chef at confirm time
        assignedChefId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantstaff",
            default: null,
            index: true,
        },
        assignedChefName: {
            type: String,
            default: "",
            trim: true,
        },
        assignedAt: {
            type: Date,
            default: null,
        },
        // Chef accepted (NOT preparing yet) + ETA until prepare starts
        kitchenAcceptedAt: {
            type: Date,
            default: null,
        },
        prepareStartsInMinutes: {
            type: Number,
            default: null,
            min: 0,
        },
        prepareStartsAt: {
            type: Date,
            default: null,
        },
        // Chef started preparing
        preparingAt: {
            type: Date,
            default: null,
        },
        packingAt: {
            type: Date,
            default: null,
        },
        readyAt: {
            type: Date,
            default: null,
        },
        // Chef sent ready order back to main/orders section
        releasedFromKitchenAt: {
            type: Date,
            default: null,
        },
        // Optional: assign to a specific rider after kitchen release
        assignedRiderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantstaff",
            default: null,
            index: true,
        },
        assignedRiderName: {
            type: String,
            default: "",
            trim: true,
        },
        riderAssignedAt: {
            type: Date,
            default: null,
        },
        deliveryAssignedAt: {
            type: Date,
            default: null,
        },
        outForDeliveryAt: {
            type: Date,
            default: null,
        },
        // Live delivery tracking (rider GPS + cached free OSRM route)
        trackingActive: {
            type: Boolean,
            default: false,
            index: true,
        },
        pickupLatitude: {
            type: String,
            default: "",
            trim: true,
        },
        pickupLongitude: {
            type: String,
            default: "",
            trim: true,
        },
        riderLocation: {
            latitude: { type: Number, default: null },
            longitude: { type: Number, default: null },
            heading: { type: Number, default: null },
            speed: { type: Number, default: null },
            accuracy: { type: Number, default: null },
            updatedAt: { type: Date, default: null },
        },
        deliveryRoute: {
            provider: { type: String, default: "", trim: true },
            distanceMeters: { type: Number, default: null, min: 0 },
            durationSeconds: { type: Number, default: null, min: 0 },
            coordinates: {
                type: [
                    {
                        latitude: { type: Number, required: true },
                        longitude: { type: Number, required: true },
                    },
                ],
                default: [],
            },
            fromLatitude: { type: Number, default: null },
            fromLongitude: { type: Number, default: null },
            toLatitude: { type: Number, default: null },
            toLongitude: { type: Number, default: null },
            fetchedAt: { type: Date, default: null },
        },
        trackingStartedAt: {
            type: Date,
            default: null,
        },
        trackingEndedAt: {
            type: Date,
            default: null,
        },
        deliveredAt: {
            type: Date,
            default: null,
        },
        rejectedAt: {
            type: Date,
            default: null,
        },
        rejectReason: {
            type: String,
            default: "",
            trim: true,
        },
        rejectedBy: {
            type: String,
            enum: ["", "owner", "kitchen", "rider"],
            default: "",
        },
        cancelledAt: {
            type: Date,
            default: null,
        },
        cancelReason: {
            type: String,
            default: "",
            trim: true,
        },
    },
    { timestamps: true }
);

orderSchema.index({ merchantId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ merchantId: 1, customerId: 1, createdAt: -1 });
orderSchema.index({ merchantId: 1, branchId: 1, createdAt: -1 });

const Order = mongoose.model("restaurantorder", orderSchema);
export default Order;
