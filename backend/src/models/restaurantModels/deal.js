import mongoose from "mongoose";

// Display-only items (what's included) — do NOT drive deal price
const dealItemSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        description: { type: String, default: "", trim: true, maxlength: 500 },
        // Included amount in this deal (e.g. 1 pc, 250 ml, 100 g)
        quantity: { type: Number, default: 1, min: 0 },
        unit: { type: String, default: "pc", trim: true, lowercase: true },
        // Max qty customer can select / included limit shown in UI
        maxQuantity: { type: Number, default: 1, min: 1 },
        image: { type: String, default: "", trim: true },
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
        // Deal sell price for this variant (independent of items)
        price: { type: Number, required: true, min: 0 },
        // Percent off (0–100)
        discount: { type: Number, default: 0, min: 0, max: 100 },
        discountType: {
            type: String,
            default: "",
            trim: true,
            lowercase: true,
        },
        sku: { type: String, default: "", trim: true },
        isActive: { type: Boolean, default: true },
        items: {
            type: [dealItemSchema],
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

const dealExtraSchema = new mongoose.Schema(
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
        // Simple mode: top-level pricing (variant mode syncs cheapest variant here)
        price: {
            type: Number,
            default: 0,
            min: 0,
        },
        discount: {
            type: Number,
            default: 0,
            min: 0,
            max: 100,
        },
        discountType: {
            type: String,
            default: "",
            trim: true,
            lowercase: true,
        },
        // Legacy aliases kept in sync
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
        // Simple mode: display items at deal level
        items: {
            type: [dealItemSchema],
            default: [],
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
        extras: {
            type: [dealExtraSchema],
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
