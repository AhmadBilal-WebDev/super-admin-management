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

    const branch = buildProductBranchArray(product, liveAllBranches);
    const variants = (product.variants || []).map((variant) => {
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
            calories: variant.calories ?? null,
            preparationTime: variant.preparationTime ?? null,
            availableDays: Array.isArray(variant.availableDays)
                ? variant.availableDays
                : [],
            availableFrom: variant.availableFrom || "",
            availableTo: variant.availableTo || "",
            recipe: variant.recipe || "",
            notes: variant.notes || "",
            allergens: Array.isArray(variant.allergens)
                ? variant.allergens
                : [],
            sku: variant.sku || "",
            isActive: variant.isActive !== false,
        };
    });

    const hasVariants = variants.length > 0;
    const base = {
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
        variants,
        addons: (product.addons || []).map((addon) => ({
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
        extras: (product.extras || []).map((extra) => ({
            id: extra._id,
            name: extra.name,
            price: extra.price ?? 0,
            image: extra.image || "",
            description: extra.description || "",
            unit: extra.unit || "pc",
            unitQuantity: extra.unitQuantity ?? 1,
            isActive: extra.isActive !== false,
            isRequired: extra.isRequired === true,
            maxQuantity: extra.maxQuantity ?? 1,
        })),
        availabilityStatus: product.availabilityStatus || "available",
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

    // Simple mode → product-level price + calories/prep/hours/days/recipe/notes/allergens
    // Variant mode → those fields only on each variant
    if (!hasVariants) {
        const pricing = formatPricingFields(product);
        return {
            ...base,
            price: pricing.price,
            discount: pricing.discount,
            discountType: product.discountType || "",
            finalPrice: pricing.finalPrice,
            hasDiscount: pricing.hasDiscount,
            discountAmount: pricing.discountAmount,
            discountPercent: pricing.discountPercent,
            calories: product.calories ?? null,
            preparationTime: product.preparationTime ?? null,
            availableDays: Array.isArray(product.availableDays)
                ? product.availableDays
                : [],
            availableFrom: product.availableFrom || "",
            availableTo: product.availableTo || "",
            recipe: product.recipe || "",
            allergens: Array.isArray(product.allergens)
                ? product.allergens
                : [],
            notes: product.notes || "",
        };
    }

    return base;
};

export { buildProductBranchArray };
export default formatProduct;
