import Deal from "../../../models/restaurantModels/deal.js";
import formatDeal from "../../../utils/restaurantUtils/formatDeal.js";
import {
    assertCatalogPermission,
    parseBoolean,
    resolveCatalogListScope,
    buildBranchVisibilityFilter,
    getMerchantBranches,
} from "../../../utils/restaurantUtils/catalogScope.js";

/**
 * Owner/staff deals list.
 * - showAllBranches=true → all deals (each deal keeps its own branch scope)
 * - branchId / branchName → that branch's deals + showAllBranches deals
 *   and each deal.branch shows the requested branch detail
 */
const getDeals = async (req, res) => {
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
            "dealscombos"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        const filter = buildBranchVisibilityFilter({
            merchantId: scope.owner._id,
            branch: scope.branch,
            showAllOnly: scope.showAllOnly,
        });

        if (req.query.isActive !== undefined || req.body?.isActive !== undefined) {
            const raw =
                req.query.isActive !== undefined
                    ? req.query.isActive
                    : req.body.isActive;
            filter.isActive = parseBoolean(raw, true);
        }

        if (req.query.availabilityStatus || req.body?.availabilityStatus) {
            filter.availabilityStatus = String(
                req.query.availabilityStatus || req.body.availabilityStatus
            )
                .trim()
                .toLowerCase();
        }

        if (req.query.sku || req.body?.sku) {
            filter.sku = String(req.query.sku || req.body.sku)
                .trim()
                .toUpperCase();
        }

        const tag = req.query.tag || req.body?.tag;
        if (tag) {
            filter.tags = String(tag).trim().toLowerCase();
        }

        const search = req.query.search || req.body?.search;
        if (search && String(search).trim()) {
            const term = String(search).trim();
            const searchClause = {
                $or: [
                    { name: { $regex: term, $options: "i" } },
                    { slug: { $regex: term, $options: "i" } },
                    { sku: { $regex: term, $options: "i" } },
                    { shortDescription: { $regex: term, $options: "i" } },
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

        const [deals, merchantBranches] = await Promise.all([
            Deal.find(filter).sort({
                displayOrder: 1,
                createdAt: -1,
            }),
            getMerchantBranches(scope.owner._id),
        ]);

        // If a specific branch was requested, deal.branch should show that branch only
        const liveAllBranches = {
            branches: scope.branch
                ? merchantBranches.filter(
                      (item) => String(item.id) === String(scope.branch._id)
                  )
                : merchantBranches,
        };

        const responseBranch = scope.branch
            ? [
                  {
                      id: scope.branch._id,
                      name: scope.branch.name,
                      slug: scope.branch.slug || "",
                      branchCode: scope.branch.branchCode || "",
                  },
              ]
            : merchantBranches;

        return res.status(200).json({
            success: true,
            message: "Deals fetched successfully",
            count: deals.length,
            frontendDomainUrl: scope.owner.frontendDomainUrl,
            showAllBranches: scope.showAllOnly === true,
            branch: responseBranch,
            deals: deals.map((deal) => formatDeal(deal, liveAllBranches)),
        });
    } catch (error) {
        console.error("Get deals error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch deals",
        });
    }
};

export default getDeals;
