import Branch from "../../../models/superadminModels/bussiness/branch.js";
import formatBranch from "../../../utils/superadminUtils/formatBranch.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import findMerchant from "../../../utils/superadminUtils/findMerchant.js";
import { hasSidebarPath } from "../../../utils/superadminUtils/hasSidebarButton.js";
import { attachEffectiveSidebar } from "../../../utils/superadminUtils/grantSidebarPath.js";

/**
 * GET /api/auth/superadmin/bussiness/:bussinessId/merchant/:merchantId/branches
 */
const getBranchesByMerchant = async (req, res) => {
    try {
        const parentBussiness = await findBussiness(req.params.bussinessId);

        if (!parentBussiness) {
            return res.status(404).json({
                success: false,
                message: "Business category not found",
            });
        }

        const merchant = await findMerchant(
            req.params.merchantId,
            parentBussiness._id
        );

        if (!merchant) {
            return res.status(404).json({
                success: false,
                message: "Merchant not found in this business category",
            });
        }

        const bussinessKey = String(parentBussiness._id);
        const merchantKey = String(merchant._id);
        await attachEffectiveSidebar(req.user);

        if (
            !hasSidebarPath(
                req.user,
                "viewbussiness",
                bussinessKey,
                merchantKey
            )
        ) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to view branches of this merchant",
            });
        }

        const filter = {
            bussinessId: parentBussiness._id,
            merchantId: merchant._id,
        };

        if (req.query.isActive !== undefined) {
            const active =
                req.query.isActive === true ||
                req.query.isActive === "true" ||
                req.query.isActive === "1";
            filter.isActive = active;
        }

        if (req.query.search && String(req.query.search).trim()) {
            const term = String(req.query.search).trim();
            filter.$or = [
                { name: { $regex: term, $options: "i" } },
                { slug: { $regex: term, $options: "i" } },
                { branchCode: { $regex: term, $options: "i" } },
                { city: { $regex: term, $options: "i" } },
                { address: { $regex: term, $options: "i" } },
            ];
        }

        const branches = await Branch.find(filter).sort({ createdAt: -1 });

        const allowedBranches = branches.filter((branch) =>
            hasSidebarPath(
                req.user,
                "viewbussiness",
                bussinessKey,
                merchantKey,
                String(branch._id)
            )
        );

        return res.status(200).json({
            success: true,
            message: "Branches fetched successfully",
            bussiness: {
                id: parentBussiness._id,
                name: parentBussiness.name,
                slug: parentBussiness.slug || "",
            },
            merchant: {
                id: merchant._id,
                name: merchant.name,
                restaurantName: merchant.name,
                slug: merchant.slug || "",
            },
            count: allowedBranches.length,
            branches: allowedBranches.map((branch) => formatBranch(branch)),
        });
    } catch (error) {
        console.error("Get branches error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch branches",
        });
    }
};

export default getBranchesByMerchant;
