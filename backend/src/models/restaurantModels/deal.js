import mongoose from "mongoose";

const dealVariantItemSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        quantity: { type: Number, default: 1, min: 1 },
        image: { type: String, default: "", trim: true },
        // Simple item price only (no item-level discount)
        price: { type: Number, required: true, min: 0 },
        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantproduct",
            default: null,
        },
    },
    { _id: true }
);

const dealVariantSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        size: { type: String, default: "", trim: true },
        portion: { type: String, default: "", trim: true },
        image: { type: String, default: "", trim: true },
        // Must equal sum of (item.price * quantity)
        price: { type: Number, required: true, min: 0 },
        // % off on items total → finalPrice
        discount: { type: Number, default: 0, min: 0, max: 100 },
        discountType: { type: String, default: "", trim: true, lowercase: true },
        sku: { type: String, default: "", trim: true },
        isActive: { type: Boolean, default: true },
        items: {
            type: [dealVariantItemSchema],
            default: [],
        },
    },
    { _id: true }
);

const dealAddonSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0, default: 0 },
        image: { type: String, default: "", trim: true },
        unit: { type: String, default: "pc", trim: true, lowercase: true },
        unitQuantity: { type: Number, default: 1, min: 0 },
        isActive: { type: Boolean, default: true },
        isRequired: { type: Boolean, default: false },
        maxQuantity: { type: Number, default: 1, min: 1 },
    },
    { _id: true }
);

const dealSchema = new mongoose.Schema(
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
        branchId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "branch",
            default: null,
            index: true,
        },
        branchName: {
            type: [String],
            default: [],
        },
        showAllBranches: {
            type: Boolean,
            default: false,
            index: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 160,
        },
        slug: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },
        sku: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },
        shortDescription: {
            type: String,
            default: "",
            trim: true,
            maxlength: 500,
        },
        description: {
            type: String,
            default: "",
            trim: true,
            maxlength: 2000,
        },
        image: {
            type: String,
            default: "",
            trim: true,
        },
        // Legacy / internal only — pricing is variant-based in API
        originalPrice: {
            type: Number,
            default: 0,
            min: 0,
        },
        discountPercent: {
            type: Number,
            default: 0,
            min: 0,
            max: 100,
        },
        dealPrice: {
            type: Number,
            default: 0,
            min: 0,
        },
        tags: {
            type: [String],
            default: [],
            index: true,
        },
        variants: {
            type: [dealVariantSchema],
            default: [],
        },
        addons: {
            type: [dealAddonSchema],
            default: [],
        },
        termsAndConditions: {
            type: String,
            default: "",
            trim: true,
            maxlength: 2000,
        },
        availabilityStatus: {
            type: String,
            enum: ["available", "out_of_stock", "unavailable"],
            default: "available",
        },
        availableDays: {
            type: [String],
            default: [],
        },
        availableFrom: {
            type: String,
            default: "",
            trim: true,
        },
        availableTo: {
            type: String,
            default: "",
            trim: true,
        },
        stockQuantity: {
            type: Number,
            default: 0,
            min: 0,
        },
        maxPerOrder: {
            type: Number,
            default: 1,
            min: 1,
        },
        calories: {
            type: Number,
            default: null,
            min: 0,
        },
        allergens: {
            type: [String],
            default: [],
        },
        preparationTime: {
            type: Number,
            default: null,
            min: 0,
        },
        notes: {
            type: String,
            default: "",
            trim: true,
            maxlength: 1000,
        },
        isFeatured: {
            type: Boolean,
            default: false,
        },
        isRecommended: {
            type: Boolean,
            default: false,
        },
        displayOrder: {
            type: Number,
            default: 0,
        },
        isActive: {
            type: Boolean,
            default: true,
            index: true,
        },
        startDate: {
            type: Date,
            default: null,
        },
        endDate: {
            type: Date,
            default: null,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
        },
        createdByType: {
            type: String,
            enum: ["owner", "staff"],
            default: "owner",
        },
    },
    { timestamps: true }
);

dealSchema.index(
    { merchantId: 1, slug: 1, showAllBranches: 1, branchId: 1 },
    { unique: true }
);
dealSchema.index(
    { merchantId: 1, sku: 1, showAllBranches: 1, branchId: 1 },
    { unique: true }
);
dealSchema.index({ merchantId: 1, displayOrder: 1, createdAt: -1 });

const Deal = mongoose.model("restaurantdeal", dealSchema);
export default Deal;
