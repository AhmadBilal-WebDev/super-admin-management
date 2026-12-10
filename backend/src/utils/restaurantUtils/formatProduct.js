import { formatCatalogTags } from "../../constants/restaurantConstant/catalogTags.js";
import { formatCreatedByDetails } from "./catalogCreatorMeta.js";
import {
    formatPricingFields,
    formatVariantPricing,
} from "./productPricing.js";

const toNameArray = (branchName) => {
    if (Array.isArray(branchName)) {
        return branchName
            .map((name) => String(name || "").trim())
            .filter(Boolean);
    }
    if (branchName) return [String(branchName).trim()].filter(Boolean);
    return [];
};

/**
 * Build branch: [{ id, name, slug, branchCode }, ...]
 * - showAllBranches → all merchant branches
 * - single branch → that branch only
 * Never null.
 */
const buildProductBranchArray = (product, liveAllBranches = null) => {
    const showAllBranches = product.showAllBranches === true;
    const liveBranches = Array.isArray(liveAllBranches?.branches)
        ? liveAllBranches.branches
        : Array.isArray(liveAllBranches)
          ? liveAllBranches
          : [];

    if (showAllBranches && liveBranches.length) {
        return liveBranches.map((b) => ({
            id: b.id || b._id || null,
            name: b.name || "",
            slug: b.slug || "",
            branchCode: b.branchCode || "",
        }));
    }

    if (!showAllBranches && liveBranches.length) {
        const branchId = product.branchId ? String(product.branchId) : null;
        if (branchId) {
            const matched = liveBranches.find(
                (b) => String(b.id || b._id) === branchId
            );
            if (matched) {
                return [
                    {
                        id: matched.id || matched._id,
                        name: matched.name || "",
                        slug: matched.slug || "",
                        branchCode: matched.branchCode || "",
                    },
                ];
            }
        }

        const names = toNameArray(product.branchName).map((n) =>
            n.toLowerCase()
        );
        if (names.length) {
            const matched = liveBranches.filter((b) =>
                names.includes(String(b.name || "").trim().toLowerCase())
            );
            if (matched.length) {
                return matched.map((b) => ({
                    id: b.id || b._id || null,
                    name: b.name || "",
                    slug: b.slug || "",
                    branchCode: b.branchCode || "",
                }));
            }
        }
    }

    // Fallback from stored fields
    const names = toNameArray(product.branchName);
    if (product.branchId) {
        return [
            {
                id: product.branchId,
                name: names[0] || "",
                slug: "",
                branchCode: "",
            },
        ];
    }

    return names.map((name) => ({
        id: null,
        name,
        slug: "",
        branchCode: "",
    }));
};

const formatProduct = (
    product,
    category = null,
    creatorsMap = null,
    liveAllBranches = null
) => {
    const tags = formatCatalogTags(product.tags || []);
    const creatorProfile =
        product.createdBy && creatorsMap
            ? creatorsMap.get(String(product.createdBy)) || null
            : null;

    const pricing = formatPricingFields(product);
    const branch = buildProductBranchArray(product, liveAllBranches);

    return {
        id: product._id,
        merchantId: product.merchantId,
        bussinessId: product.bussinessId,
        branch,
        showAllBranches: product.showAllBranches === true,
        categoryId: product.categoryId,
        category: category
            ? {
                  id: category._id || category.id,
                  name: category.name,
                  slug: category.slug || "",
                  showAllBranches: category.showAllBranches === true,
              }
            : null,
        name: product.name,
        slug: product.slug || "",
        sku: product.sku || "",
        description: product.description || "",
        image: product.image || "",
        tags,
        price: pricing.price,
        discount: pricing.discount,
        finalPrice: pricing.finalPrice,
        hasDiscount: pricing.hasDiscount,
        discountAmount: pricing.discountAmount,
        discountPercent: pricing.discountPercent,
        variants: (product.variants || []).map((variant) => {
            const vp = formatVariantPricing(variant);
            return {
                id: variant._id,
                name: variant.name,
                size: variant.size || "",
                portion: variant.portion || "",
                price: vp.price,
                discount: vp.discount,
                finalPrice: vp.finalPrice,
                hasDiscount: vp.hasDiscount,
                discountAmount: vp.discountAmount,
                discountPercent: vp.discountPercent,
                sku: variant.sku || "",
                isActive: variant.isActive !== false,
            };
        }),
        addons: (product.addons || []).map((addon) => ({
            id: addon._id,
            name: addon.name,
            price: addon.price ?? 0,
            isActive: addon.isActive !== false,
            isRequired: addon.isRequired === true,
            maxQuantity: addon.maxQuantity ?? 1,
        })),
        availabilityStatus: product.availabilityStatus || "available",
        availableDays: Array.isArray(product.availableDays)
            ? product.availableDays
            : [],
        availableFrom: product.availableFrom || "",
        availableTo: product.availableTo || "",
        ingredients: (product.ingredients || []).map((item) => ({
            id: item._id,
            name: item.name,
            quantity: item.quantity ?? 0,
            unit: item.unit || "",
        })),
        stockQuantity: product.stockQuantity ?? 0,
        recipe: product.recipe || "",
        calories: product.calories ?? null,
        allergens: Array.isArray(product.allergens) ? product.allergens : [],
        preparationTime: product.preparationTime ?? null,
        notes: product.notes || "",
        isFeatured:
            product.isFeatured === true ||
            tags.some((tag) => tag.key === "featured"),
        isRecommended:
            product.isRecommended === true ||
            tags.some((tag) => tag.key === "recommended"),
        isActive: product.isActive !== false,
        displayOrder: product.displayOrder ?? 0,
        sort: product.displayOrder ?? 0,
        ...formatCreatedByDetails(product, creatorProfile),
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
    };
};

export { buildProductBranchArray };
export default formatProduct;
