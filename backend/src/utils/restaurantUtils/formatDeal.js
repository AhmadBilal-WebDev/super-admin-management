import { formatCatalogTags } from "../../constants/restaurantConstant/catalogTags.js";
import { formatVariantPricing } from "./productPricing.js";
import { buildProductBranchArray } from "./formatProduct.js";

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

const formatVariantItem = (item) => {
    const price = roundMoney(item.price ?? 0);
    const quantity = item.quantity ?? 1;

    return {
        id: item._id,
        name: item.name,
        quantity,
        image: item.image || "",
        price,
        lineTotal: roundMoney(price * quantity),
        productId: item.productId || null,
    };
};

const formatDeal = (deal, liveAllBranches = null) => {
    const tags = formatCatalogTags(deal.tags || []);
    const branch = buildProductBranchArray(deal, liveAllBranches);

    const variants = (deal.variants || []).map((variant) => {
        const items = (variant.items || []).map(formatVariantItem);
        const itemsSubtotal = roundMoney(
            items.reduce((sum, item) => sum + item.lineTotal, 0)
        );
        const vp = formatVariantPricing({
            price: variant.price ?? itemsSubtotal,
            discount: variant.discount ?? 0,
        });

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
            itemsSubtotal,
            sku: variant.sku || "",
            isActive: variant.isActive !== false,
            items,
        };
    });

    return {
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
};

export default formatDeal;
