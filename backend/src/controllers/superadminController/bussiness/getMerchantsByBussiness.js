import Merchant from "../../../models/superadminModels/bussiness/merchant.js";
import formatMerchant from "../../../utils/superadminUtils/formatMerchant.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import { hasSidebarPath } from "../../../utils/superadminUtils/hasSidebarButton.js";
import { attachEffectiveSidebar } from "../../../utils/superadminUtils/grantSidebarPath.js";

const getMerchantsByBussiness = async (req, res) => {
    try {
        const parentBussiness = await findBussiness(req.params.bussinessId);

        if (!parentBussiness) {
            return res.status(404).json({
                success: false,
                message: "Business category not found",
            });
        }

        const bussinessKey = String(parentBussiness._id);
        await attachEffectiveSidebar(req.user);

        if (!hasSidebarPath(req.user, "viewbussiness", bussinessKey)) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to view merchants of this business",
            });
        }

        const filter = { bussinessId: parentBussiness._id };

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
                { ownerEmail: { $regex: term, $options: "i" } },
                { ownerFirstName: { $regex: term, $options: "i" } },
                { ownerLastName: { $regex: term, $options: "i" } },
            ];
        }

        const merchants = await Merchant.find(filter).sort({ createdAt: -1 });

        const allowedMerchants = merchants.filter((merchant) =>
            hasSidebarPath(
                req.user,
                "viewbussiness",
                bussinessKey,
                String(merchant._id)
            )
        );

        return res.status(200).json({
            success: true,
            message: "Merchants fetched successfully",
            bussiness: {
                id: parentBussiness._id,
                name: parentBussiness.name,
                slug: parentBussiness.slug || "",
                description: parentBussiness.description || "",
            },
            count: allowedMerchants.length,
            merchants: allowedMerchants.map((merchant) =>
                formatMerchant(merchant)
            ),
        });
    } catch (error) {
        console.error("Get merchants error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch merchants",
        });
    }
};

export default getMerchantsByBussiness;
