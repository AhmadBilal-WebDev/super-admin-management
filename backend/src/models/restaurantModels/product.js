import mongoose from "mongoose";

const variantSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        size: { type: String, default: "", trim: true },
        portion: { type: String, default: "", trim: true },
        image: { type: String, default: "", trim: true },
        price: { type: Number, required: true, min: 0 },
        // Percent off (0–100). finalPrice = price - price*discount/100
        discount: { type: Number, default: 0, min: 0, max: 100 },
        // Purpose of discount: promo | seasonal | happy_hour | clearance | launch | loyalty | flash | festival | other
        discountType: { type: String, default: "", trim: true, lowercase: true },
        calories: { type: Number, default: null, min: 0 },
        preparationTime: { type: Number, default: null, min: 0 },
        // Hours / days for this variant only
        availableDays: { type: [String], default: [] },
        availableFrom: { type: String, default: "", trim: true },
        availableTo: { type: String, default: "", trim: true },
        recipe: { type: String, default: "", trim: true, maxlength: 5000 },
        notes: { type: String, default: "", trim: true, maxlength: 1000 },
        allergens: { type: [String], default: [] },
        // Legacy fields (ignored by API)
        sellingPrice: { type: Number, default: null, min: 0, select: false },
        discountPrice: { type: Number, default: null, min: 0, select: false },
        sku: { type: String, default: "", trim: true },
        isActive: { type: Boolean, default: true },
    },
    { _id: true }
);

const addonSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0, default: 0 },
        image: { type: String, default: "", trim: true },
        // Unit for quantity selection: pc | kg | g | ml | l | portion | pack
        unit: { type: String, default: "pc", trim: true, lowercase: true },
        // Base amount per 1 selected qty (e.g. 1 pc, 0.5 kg)
        unitQuantity: { type: Number, default: 1, min: 0 },
        isActive: { type: Boolean, default: true },
        isRequired: { type: Boolean, default: false },
        maxQuantity: { type: Number, default: 1, min: 1 },
    },
    { _id: true }
);

// Extras = optional extras WITH image
const extraSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0, default: 0 },
        image: { type: String, default: "", trim: true },
        description: { type: String, default: "", trim: true, maxlength: 500 },
        unit: { type: String, default: "pc", trim: true, lowercase: true },
        unitQuantity: { type: Number, default: 1, min: 0 },
        isActive: { type: Boolean, default: true },
        isRequired: { type: Boolean, default: false },
        maxQuantity: { type: Number, default: 1, min: 1 },
    },
    { _id: true }
);

const ingredientSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        quantity: { type: Number, default: 0, min: 0 },
        unit: { type: String, default: "pc", trim: true, lowercase: true },
    },
    { _id: true }
);

const productSchema = new mongoose.Schema(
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
        categoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "restaurantcategory",
            required: true,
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
        tags: {
            type: [String],
            default: [],
            index: true,
        },
        // Kept for old docs; ignored in create/update/format APIs
        costPrice: {
            type: Number,
            default: 0,
            min: 0,
            select: false,
        },
        // Legacy / internal — synced from cheapest active variant (API is variant-based)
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
        // Legacy fields (ignored by create/update/format APIs)
        sellingPrice: {
            type: Number,
            default: null,
            min: 0,
            select: false,
        },
        discountPrice: {
            type: Number,
            default: null,
            min: 0,
            select: false,
        },
        tax: {
            type: Number,
            default: 0,
            min: 0,
            select: false,
        },
        variants: {
            type: [variantSchema],
            default: [],
        },
        addons: {
            type: [addonSchema],
            default: [],
        },
        extras: {
            type: [extraSchema],
            default: [],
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
        ingredients: {
            type: [ingredientSchema],
            default: [],
        },
        stockQuantity: {
            type: Number,
            default: 0,
            min: 0,
        },
        recipe: {
            type: String,
            default: "",
            trim: true,
            maxlength: 5000,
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
        isActive: {
            type: Boolean,
            default: true,
        },
        displayOrder: {
            type: Number,
            default: 0,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
            index: true,
        },
        createdByType: {
            type: String,
            enum: ["owner", "staff"],
            default: "owner",
        },
        createdByName: {
            type: String,
            default: "",
            trim: true,
        },
        createdByRole: {
            type: String,
            default: "",
            trim: true,
        },
        createdByStaffType: {
            type: String,
            default: "",
            trim: true,
        },
    },
    { timestamps: true }
);

productSchema.index(
    { merchantId: 1, sku: 1, showAllBranches: 1, branchId: 1 },
    { unique: true }
);
productSchema.index(
    { merchantId: 1, slug: 1, showAllBranches: 1, branchId: 1 },
    { unique: true }
);
productSchema.index({ merchantId: 1, categoryId: 1, displayOrder: 1 });

const Product = mongoose.model("restaurantproduct", productSchema);
export default Product;
