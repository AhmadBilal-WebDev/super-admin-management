import Deal from "../../../models/restaurantModels/deal.js";
import formatDeal from "../../../utils/restaurantUtils/formatDeal.js";
import findMerchantByDomain from "../../../utils/restaurantUtils/findMerchantByDomain.js";
import {
    resolveBranchForMerchant,
    buildBranchVisibilityFilter,
    getMerchantBranches,
    parseBoolean,
} from "../../../utils/restaurantUtils/catalogScope.js";

const pickValue = (...values) => {
    for (const value of values) {
        if (value === undefined || value === null) continue;
        const text = String(Array.isArray(value) ? value[0] : value).trim();
        if (text) return text;
    }
    return "";
};

/**
 * Public deals — no auth.
 * Requires frontendDomainUrl + branchName (or branchId).
 * Returns: that branch's deals + showAllBranches deals.
 * Each deal.branch = the requested branch detail only.
 */
const getPublicDeals = async (req, res) => {
    try {
        const merchantResult = await findMerchantByDomain(req);

        if (merchantResult.error) {
            return res.status(merchantResult.error.status).json({
                success: false,
                message: merchantResult.error.message,
            });
        }

        const { merchant } = merchantResult;
        const now = new Date();

        const branchId = pickValue(
            req.body?.branchId,
            req.body?.branch_id,
            req.query?.branchId,
            req.query?.branch_id
        );
        const branchName = pickValue(
            req.body?.branchName,
            req.body?.branch,
            req.query?.branchName,
            req.query?.branch
        );

        if (!branchId && !branchName) {
            return res.status(400).json({
                success: false,
                message: "branchName (or branchId) is required",
            });
        }

        const branchResult = await resolveBranchForMerchant(merchant, {
            branchId: branchId || undefined,
            branchName: branchName || undefined,
        });

        if (branchResult.error) {
            return res.status(branchResult.error.status).json({
                success: false,
                message: branchResult.error.message,
            });
        }

        const branch = branchResult.branch;

        if (branch.isActive === false) {
            return res.status(400).json({
                success: false,
                message: "This branch is inactive",
            });
        }

        // Only this branch + deals marked showAllBranches
        const filter = buildBranchVisibilityFilter({
            merchantId: merchant._id,
            branch,
            showAllOnly: false,
        });

        filter.isActive = true;

        const dateClause = [
            {
                $or: [{ startDate: null }, { startDate: { $lte: now } }],
            },
            {
                $or: [{ endDate: null }, { endDate: { $gte: now } }],
            },
        ];

        if (filter.$or) {
            filter.$and = [{ $or: filter.$or }, ...dateClause];
            delete filter.$or;
        } else {
            filter.$and = dateClause;
        }

        const availabilityStatus = pickValue(
            req.body?.availabilityStatus,
            req.query?.availabilityStatus
        );
        if (availabilityStatus) {
            filter.availabilityStatus = availabilityStatus.toLowerCase();
        }

        const tag = pickValue(req.body?.tag, req.query?.tag);
        if (tag) {
            filter.tags = tag.toLowerCase();
        }

        const search = pickValue(req.body?.search, req.query?.search);
        if (search) {
            const searchClause = {
                $or: [
                    { name: { $regex: search, $options: "i" } },
                    { slug: { $regex: search, $options: "i" } },
                    { sku: { $regex: search, $options: "i" } },
                    { shortDescription: { $regex: search, $options: "i" } },
                    { description: { $regex: search, $options: "i" } },
                ],
            };

            if (filter.$and) {
                filter.$and.push(searchClause);
            } else if (filter.$or) {
                const branchOr = filter.$or;
                delete filter.$or;
                filter.$and = [{ $or: branchOr }, searchClause];
            } else {
                Object.assign(filter, searchClause);
            }
        }

        const featuredRaw = pickValue(
            req.body?.isFeatured,
            req.query?.isFeatured
        );
        if (featuredRaw !== "") {
            filter.isFeatured = parseBoolean(featuredRaw, true);
        }

        const [deals, merchantBranches] = await Promise.all([
            Deal.find(filter).sort({
                displayOrder: 1,
                createdAt: -1,
            }),
            getMerchantBranches(merchant._id),
        ]);

        const requestedBranch = {
            id: branch._id,
            name: branch.name,
            slug: branch.slug || "",
            branchCode: branch.branchCode || "",
        };

        // Response branch list = only the requested branch (not every store)
        const liveAllBranches = {
            branches: merchantBranches.filter(
                (item) => String(item.id) === String(branch._id)
            ),
        };

        return res.status(200).json({
            success: true,
            message: "Deals fetched successfully",
            count: deals.length,
            frontendDomainUrl: merchant.frontendDomainUrl,
            branch: [requestedBranch],
            deals: deals.map((deal) => formatDeal(deal, liveAllBranches)),
        });
    } catch (error) {
        console.error("Get public deals error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch deals",
        });
    }
};

export default getPublicDeals;
