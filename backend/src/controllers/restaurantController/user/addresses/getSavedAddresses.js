import Customer from "../../../../models/restaurantModels/customer.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { formatSavedAddresses } from "../../../../utils/restaurantUtils/formatSavedAddress.js";

/**
 * GET /api/restaurant/user/addresses
 * Optional query: branchId — filter addresses for one branch
 */
const getSavedAddresses = async (req, res) => {
    try {
        const merchant = req.merchant;

        const domainCheck = assertOwnerDomain(
            merchant,
            getFrontendDomainFromRequest(req)
        );
        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        const customer = await Customer.findById(req.customer._id).select(
            "savedAddresses"
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found",
            });
        }

        let list = customer.savedAddresses || [];
        const branchId =
            req.query?.branchId ||
            req.query?.branch_id ||
            req.body?.branchId ||
            "";

        if (branchId) {
            list = list.filter(
                (addr) => String(addr.branchId) === String(branchId)
            );
        }

        // Default first, then newest
        const sorted = [...list].sort((a, b) => {
            if (a.isDefault === true && b.isDefault !== true) return -1;
            if (b.isDefault === true && a.isDefault !== true) return 1;
            return (
                new Date(b.updatedAt || b.createdAt || 0) -
                new Date(a.updatedAt || a.createdAt || 0)
            );
        });

        return res.status(200).json({
            success: true,
            message: "Addresses fetched successfully",
            count: sorted.length,
            addresses: formatSavedAddresses(sorted),
        });
    } catch (error) {
        console.error("Get saved addresses error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch addresses",
        });
    }
};

export default getSavedAddresses;
