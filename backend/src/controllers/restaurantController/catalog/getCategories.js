import Category from "../../../models/restaurantModels/category.js";
import Product from "../../../models/restaurantModels/product.js";
import formatCategory from "../../../utils/restaurantUtils/formatCategory.js";
import formatProduct from "../../../utils/restaurantUtils/formatProduct.js";
import {
    assertCatalogPermission,
    parseBoolean,
    resolveCatalogListScope,
    buildBranchVisibilityFilter,
    getMerchantBranches,
    formatCatalogBranchItem,
} from "../../../utils/restaurantUtils/catalogScope.js";
import { loadCatalogCreatorProfiles } from "../../../utils/restaurantUtils/catalogCreatorMeta.js";

const getCategories = async (req, res) => {
    try {
        const scope = await resolveCatalogListScope(req);

        if (scope.error) {
            return res.status(scope.error.status).json({
                success: false,
                message: scope.error.message,
            });
        }

        const permissionCheck = assertCatalogPermission(
            scope.account,
            "catalog",
            "categories"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        // showAllBranches=true (query) → saari categories
        // specific branch → us branch ki + jo categories all-branches pe save hui
        //   (array mein yeh branch ho / showAllBranches:true)
        // doosri branch-only categories nahi aati
        const filter = buildBranchVisibilityFilter({
            merchantId: scope.owner._id,
            branch: scope.branch,
            showAllOnly: scope.showAllOnly,
            includeSharedAllBranches: true,
        });

        // Default: active + inactive both. Only filter if client sends isActive.
        if (
            req.query.isActive !== undefined &&
            String(req.query.isActive).trim() !== ""
        ) {
            filter.isActive = parseBoolean(req.query.isActive, true);
        }

        if (req.query.tag) {
            filter.tags = String(req.query.tag).trim().toLowerCase();
        }

        if (req.query.search && String(req.query.search).trim()) {
            const term = String(req.query.search).trim();
            const searchClause = {
                $or: [
                    { name: { $regex: term, $options: "i" } },
                    { slug: { $regex: term, $options: "i" } },
                    { description: { $regex: term, $options: "i" } },
                ],
            };

            if (filter.$or) {
                filter.$and = [{ $or: filter.$or }, searchClause];
                delete filter.$or;
            } else {
                Object.assign(filter, searchClause);
            }
        }

        const categories = await Category.find(filter).sort({
            displayOrder: 1,
            createdAt: -1,
        });

        const merchantBranches = await getMerchantBranches(scope.owner._id);
        const liveAllBranches = {
            branches: merchantBranches,
            branchIds: merchantBranches.map((b) => b.id),
            branchNames: merchantBranches.map((b) => b.name).filter(Boolean),
        };

        const includeProducts = parseBoolean(req.query.includeProducts, true);
        let productsByCategory = new Map();

        if (includeProducts && categories.length) {
            const productFilter = buildBranchVisibilityFilter({
                merchantId: scope.owner._id,
                branch: scope.branch,
                showAllOnly: scope.showAllOnly,
                includeSharedAllBranches: true,
            });

            productFilter.categoryId = {
                $in: categories.map((category) => category._id),
            };

            if (req.query.productIsActive !== undefined) {
                productFilter.isActive = parseBoolean(
                    req.query.productIsActive,
                    true
                );
            }

            const products = await Product.find(productFilter).sort({
                displayOrder: 1,
                createdAt: -1,
            });

            const productCreatorsMap =
                await loadCatalogCreatorProfiles(products);

            productsByCategory = products.reduce((map, product) => {
                const key = String(product.categoryId);
                const list = map.get(key) || [];
                list.push(
                    formatProduct(
                        product,
                        null,
                        productCreatorsMap,
                        liveAllBranches
                    )
                );
                map.set(key, list);
                return map;
            }, new Map());
        }

        // Always array — never null
        // single branch filter → [that branch]; else → all merchant branches
        const branch = scope.branch
            ? [formatCatalogBranchItem(scope.branch)]
            : merchantBranches;

        const creatorsMap = await loadCatalogCreatorProfiles(categories);

        return res.status(200).json({
            success: true,
            message: "Categories fetched successfully",
            count: categories.length,
            frontendDomainUrl: scope.owner.frontendDomainUrl,
            showAllBranches: scope.showAllOnly === true,
            branch,
            categories: categories.map((category) =>
                formatCategory(
                    category,
                    includeProducts
                        ? productsByCategory.get(String(category._id)) || []
                        : null,
                    liveAllBranches,
                    creatorsMap
                )
            ),
        });
    } catch (error) {
        console.error("Get categories error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch categories",
        });
    }
};

export default getCategories;
