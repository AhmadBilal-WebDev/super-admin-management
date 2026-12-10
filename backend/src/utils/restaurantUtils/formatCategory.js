import { formatCatalogTags } from "../../constants/restaurantConstant/catalogTags.js";
import { formatCreatedByDetails } from "./catalogCreatorMeta.js";

const formatCategoryProductNames = (products = []) =>
    (Array.isArray(products) ? products : []).map((item) => ({
        productId: item.productId,
        name: item.name,
        sku: item.sku || "",
    }));

const toNameArray = (branchName) => {
    if (Array.isArray(branchName)) {
        return branchName
            .map((name) => String(name || "").trim())
            .filter(Boolean);
    }
    if (branchName) return [String(branchName).trim()].filter(Boolean);
    return [];
};

const toIdArray = (category) => {
    if (Array.isArray(category.branchIds) && category.branchIds.length) {
        return category.branchIds.map((id) => id);
    }
    if (category.branchId) return [category.branchId];
    return [];
};

/**
 * Build branch: [{ id, name, slug, branchCode }, ...]
 * - 1 branch → 1 item
 * - all branches → all items (from liveAllBranches)
 * Never null.
 */
const buildBranchArray = (category, liveAllBranches = null) => {
    const showAllBranches = category.showAllBranches === true;

    if (
        showAllBranches &&
        Array.isArray(liveAllBranches?.branches) &&
        liveAllBranches.branches.length
    ) {
        return liveAllBranches.branches.map((b) => ({
            id: b.id,
            name: b.name || "",
            slug: b.slug || "",
            branchCode: b.branchCode || "",
        }));
    }

    if (
        Array.isArray(liveAllBranches?.branches) &&
        !showAllBranches &&
        liveAllBranches.branches.length
    ) {
        const ids = toIdArray(category).map(String);
        const matched = liveAllBranches.branches.filter((b) =>
            ids.includes(String(b.id))
        );
        if (matched.length) {
            return matched.map((b) => ({
                id: b.id,
                name: b.name || "",
                slug: b.slug || "",
                branchCode: b.branchCode || "",
            }));
        }
    }

    // Fallback from stored fields (no slug/code if not in live list)
    const ids = toIdArray(category);
    const names = toNameArray(category.branchName);
    const len = Math.max(ids.length, names.length);
    const result = [];

    for (let i = 0; i < len; i += 1) {
        result.push({
            id: ids[i] || null,
            name: names[i] || "",
            slug: "",
            branchCode: "",
        });
    }

    return result;
};

const formatCategory = (
    category,
    fullProducts = null,
    liveAllBranches = null,
    creatorsMap = null
) => {
    const tags = formatCatalogTags(category.tags || []);
    const productNames = formatCategoryProductNames(category.products || []);
    const showAllBranches = category.showAllBranches === true;
    const branch = buildBranchArray(category, liveAllBranches);
    const creatorProfile =
        category.createdBy && creatorsMap
            ? creatorsMap.get(String(category.createdBy)) || null
            : null;

    const formatted = {
        id: category._id,
        merchantId: category.merchantId,
        bussinessId: category.bussinessId,
        branch,
        showAllBranches,
        name: category.name,
        slug: category.slug || "",
        description: category.description || "",
        image: category.image || "",
        displayOrder: category.displayOrder ?? 0,
        sort: category.displayOrder ?? 0,
        isActive: category.isActive !== false,
        isFeatured:
            category.isFeatured === true ||
            tags.some((tag) => tag.key === "featured"),
        tags,
        products: productNames,
        productsCount: productNames.length,
        ...formatCreatedByDetails(category, creatorProfile),
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
    };

    if (Array.isArray(fullProducts)) {
        formatted.productDetails = fullProducts;
    }

    return formatted;
};

export default formatCategory;
