import { formatCatalogTags } from "../../constants/restaurantConstant/catalogTags.js";
import {
    formatPricingFields,
    formatVariantPricing,
} from "./productPricing.js";
import { buildProductBranchArray } from "./formatProduct.js";

const formatDealItem = (item) => {
    const quantity = item.quantity ?? 1;
    const maxQuantity = item.maxQuantity ?? quantity;

    return {
        id: item._id,
        name: item.name,
        description: item.description || "",
        quantity,
        unit: item.unit || "pc",
        maxQuantity,
        image: item.image || "",
        productId: item.productId || null,
    };
};

const formatDeal = (deal, liveAllBranches = null) => {
    const tags = formatCatalogTags(deal.tags || []);
    const branch = buildProductBranchArray(deal, liveAllBranches);

    const variants = (deal.variants || []).map((variant) => {
        const items = (variant.items || []).map(formatDealItem);
        const vp = formatVariantPricing(variant);

        return {
            id: variant._id,
            name: variant.name,
            size: variant.size || "",
            portion: variant.portion || "",
            image: variant.image || "",
            price: vp.price,
            discount: vp.discount,
            discountType: variant.discountType || "",
            finalPrice: vp.finalPrice,
            hasDiscount: vp.hasDiscount,
            discountAmount: vp.discountAmount,
            discountPercent: vp.discountPercent,
            sku: variant.sku || "",
            isActive: variant.isActive !== false,
            items,
        };
    });

    const hasVariants = variants.length > 0;

    const base = {
        id: deal._id,
        merchantId: deal.merchantId,
        bussinessId: deal.bussinessId,
        branch,
        showAllBranches: deal.showAllBranches === true,
        name: deal.name,
        slug: deal.slug || "",
        sku: deal.sku || "",
        shortDescription: deal.shortDescription || "",
        description: deal.description || "",
        image: deal.image || "",
        tags,
        variants,
        addons: (deal.addons || []).map((addon) => ({
            id: addon._id,
            name: addon.name,
            price: addon.price ?? 0,
            image: addon.image || "",
            unit: addon.unit || "pc",
            unitQuantity: addon.unitQuantity ?? 1,
            isActive: addon.isActive !== false,
            isRequired: addon.isRequired === true,
            maxQuantity: addon.maxQuantity ?? 1,
        })),
        extras: (deal.extras || []).map((extra) => ({
            id: extra._id,
            name: extra.name,
            price: extra.price ?? 0,
            image: extra.image || "",
            unit: extra.unit || "pc",
            unitQuantity: extra.unitQuantity ?? 1,
            isActive: extra.isActive !== false,
            isRequired: extra.isRequired === true,
            maxQuantity: extra.maxQuantity ?? 1,
        })),
        termsAndConditions: deal.termsAndConditions || "",
        availabilityStatus: deal.availabilityStatus || "available",
        availableDays: Array.isArray(deal.availableDays)
            ? deal.availableDays
            : [],
        availableFrom: deal.availableFrom || "",
        availableTo: deal.availableTo || "",
        stockQuantity: deal.stockQuantity ?? 0,
        maxPerOrder: deal.maxPerOrder ?? 1,
        calories: deal.calories ?? null,
        allergens: Array.isArray(deal.allergens) ? deal.allergens : [],
        preparationTime: deal.preparationTime ?? null,
        notes: deal.notes || "",
        isFeatured:
            deal.isFeatured === true ||
            tags.some((tag) => tag.key === "featured"),
        isRecommended:
            deal.isRecommended === true ||
            tags.some((tag) => tag.key === "recommended"),
        displayOrder: deal.displayOrder ?? 0,
        sort: deal.displayOrder ?? 0,
        isActive: deal.isActive !== false,
        startDate: deal.startDate || null,
        endDate: deal.endDate || null,
        createdBy: deal.createdBy || null,
        createdByType: deal.createdByType || "owner",
        createdAt: deal.createdAt,
        updatedAt: deal.updatedAt,
    };

    // Simple mode → top-level price/discount/items
    // Variant mode → those fields only on each variant
    if (!hasVariants) {
        const pricing = formatPricingFields({
            price: deal.price ?? deal.originalPrice ?? 0,
            discount: deal.discount ?? deal.discountPercent ?? 0,
        });

        return {
            ...base,
            price: pricing.price,
            discount: pricing.discount,
            discountType: deal.discountType || "",
            finalPrice: pricing.finalPrice,
            hasDiscount: pricing.hasDiscount,
            discountAmount: pricing.discountAmount,
            discountPercent: pricing.discountPercent,
            items: (deal.items || []).map(formatDealItem),
        };
    }

    return base;
};

export default formatDeal;
