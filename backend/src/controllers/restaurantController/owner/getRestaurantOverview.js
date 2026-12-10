import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
    getRestaurantActor,
} from "../../../utils/restaurantUtils/findManageableStaff.js";
import { resolveBranchForMerchant } from "../../../utils/restaurantUtils/catalogScope.js";
import {
    buildOverviewDateRanges,
    DEFAULT_TZ,
} from "../../../utils/restaurantUtils/overviewDateRanges.js";
import { resolveOverviewPermissions } from "../../../utils/restaurantUtils/overviewPermissions.js";
import buildRestaurantOverview from "../../../utils/restaurantUtils/buildRestaurantOverview.js";

/**
 * Permission-based restaurant dashboard overview.
 * GET /api/restaurant/overview
 * GET /api/restaurant/dashboard/overview
 *
 * Query:
 *  - branchId | branchName (optional)
 *  - timeZone (optional, default Asia/Karachi)
 *
 * Headers: Authorization Bearer + x-frontend-domain-url
 */
const getRestaurantOverview = async (req, res) => {
    try {
        const { actor, owner, accountType } = getRestaurantActor(req);

        const domainCheck = assertOwnerDomain(
            owner,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        const account =
            accountType === "staff"
                ? {
                      ...(typeof actor.toObject === "function"
                          ? actor.toObject()
                          : actor),
                      accountType: "staff",
                  }
                : {
                      ...(typeof owner.toObject === "function"
                          ? owner.toObject()
                          : owner),
                      accountType: "owner",
                  };

        const permissions = resolveOverviewPermissions({
            accountType,
            account,
        });

        if (!permissions.canAccessApi) {
            return res.status(403).json({
                success: false,
                message:
                    "You do not have permission to view dashboard overview",
                permissions: {
                    canViewOverview: false,
                    canViewOrders: false,
                    canViewIncome: false,
                    canViewKitchen: false,
                    canViewDelivery: false,
                },
            });
        }

        let branchFilter = null;
        let branchId = null;
        let branchMeta = null;
        let allowedBranchIds = null;

        if (
            accountType === "staff" &&
            actor.accessAllBranches !== true
        ) {
            const allowedIds = Array.isArray(actor.branchIds)
                ? actor.branchIds
                : [];

            if (!allowedIds.length) {
                return res.status(200).json({
                    success: true,
                    message: "Overview fetched (no branch access)",
                    overview: {
                        permissions: {
                            canViewOverview: permissions.canViewOverview,
                            canViewOrders: permissions.canViewOrders,
                            canViewIncome: permissions.canViewIncome,
                            canViewKitchen: permissions.canViewKitchen,
                            canViewDelivery: permissions.canViewDelivery,
                        },
                        orders: null,
                        income: null,
                        kitchen: null,
                        delivery: null,
                    },
                });
            }

            allowedBranchIds = allowedIds;
            branchFilter = { branchId: { $in: allowedIds } };
        }

        const qBranchId = req.query.branchId
            ? String(req.query.branchId).trim()
            : "";
        const qBranchName = req.query.branchName
            ? String(req.query.branchName).trim()
            : "";

        if (qBranchId || qBranchName) {
            const branchResult = await resolveBranchForMerchant(owner, {
                branchId: qBranchId || undefined,
                branchName: qBranchName || undefined,
            });

            if (branchResult.error) {
                return res.status(branchResult.error.status).json({
                    success: false,
                    message: branchResult.error.message,
                });
            }

            if (
                accountType === "staff" &&
                actor.accessAllBranches !== true
            ) {
                const allowedIds = Array.isArray(actor.branchIds)
                    ? actor.branchIds
                    : [];
                const allowed = allowedIds.some(
                    (id) =>
                        String(id) === String(branchResult.branch._id)
                );
                if (!allowed) {
                    return res.status(403).json({
                        success: false,
                        message: "You do not have access to this branch",
                    });
                }
            }

            branchId = branchResult.branch._id;
            branchFilter = { branchId };
            branchMeta = {
                id: branchResult.branch._id,
                name: branchResult.branch.name || "",
            };
        } else if (
            branchFilter?.branchId &&
            !branchFilter.branchId.$in
        ) {
            branchId = branchFilter.branchId;
        }

        const timeZone =
            String(req.query.timeZone || req.query.timezone || DEFAULT_TZ)
                .trim() || DEFAULT_TZ;

        const ranges = buildOverviewDateRanges(new Date(), timeZone);

        const overview = await buildRestaurantOverview({
            merchantId: owner._id,
            branchFilter,
            branchId,
            allowedBranchIds,
            ranges,
            permissions,
            actorStaffId:
                accountType === "staff" ? actor._id || actor.staffId : null,
            currency: "PKR",
        });

        return res.status(200).json({
            success: true,
            message: "Overview fetched successfully",
            branch: branchMeta,
            overview,
        });
    } catch (error) {
        console.error("Get restaurant overview error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch overview",
        });
    }
};

export default getRestaurantOverview;
