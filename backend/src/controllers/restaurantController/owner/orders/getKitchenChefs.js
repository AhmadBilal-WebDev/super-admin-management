import Staff from "../../../../models/restaurantModels/staff.js";
import Order from "../../../../models/restaurantModels/order.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
    getRestaurantActor,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";

const BUSY_STATUSES = [
    "confirmed",
    "kitchen_accepted",
    "preparing",
    "packing",
    "ready",
];

const isChefRole = (roleName = "") =>
    /chef|cook|kitchen/i.test(String(roleName || "").trim());

/**
 * List chefs with busy/available status for assign-on-confirm UI
 * GET /orders/chefs
 */
const getKitchenChefs = async (req, res) => {
    try {
        const { owner } = getRestaurantActor(req);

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

        const branchId = req.query.branchId
            ? String(req.query.branchId).trim()
            : "";

        const staffFilter = {
            merchantId: owner._id,
            isActive: true,
        };

        // Default: chef/cook/kitchen roles. ?allStaff=true → all active staff
        const allStaff =
            String(req.query.allStaff || "").toLowerCase() === "true";

        const staffList = await Staff.find(staffFilter)
            .select(
                "firstName lastName roleName profilePitcher email contactNumber countryCode accessAllBranches branchIds branchNames isActive"
            )
            .sort({ firstName: 1, lastName: 1 });

        let chefs = allStaff
            ? staffList
            : staffList.filter((s) => isChefRole(s.roleName));

        if (branchId) {
            chefs = chefs.filter((chef) => {
                if (chef.accessAllBranches === true) return true;
                return (chef.branchIds || []).some(
                    (id) => String(id) === String(branchId)
                );
            });
        }

        const chefIds = chefs.map((c) => c._id);

        const busyAgg = chefIds.length
            ? await Order.aggregate([
                  {
                      $match: {
                          merchantId: owner._id,
                          assignedChefId: { $in: chefIds },
                          status: { $in: BUSY_STATUSES },
                      },
                  },
                  {
                      $group: {
                          _id: "$assignedChefId",
                          activeOrdersCount: { $sum: 1 },
                      },
                  },
              ])
            : [];

        const busyMap = new Map(
            busyAgg.map((row) => [
                String(row._id),
                row.activeOrdersCount || 0,
            ])
        );

        const result = chefs.map((chef) => {
            const activeOrdersCount = busyMap.get(String(chef._id)) || 0;
            const isBusy = activeOrdersCount > 0;

            return {
                id: chef._id,
                name: `${chef.firstName || ""} ${chef.lastName || ""}`.trim(),
                firstName: chef.firstName || "",
                lastName: chef.lastName || "",
                roleName: chef.roleName || "",
                profilePitcher: chef.profilePitcher || "",
                email: chef.email || "",
                countryCode: chef.countryCode || "",
                contactNumber: chef.contactNumber || "",
                accessAllBranches: chef.accessAllBranches === true,
                branchIds: chef.branchIds || [],
                branchNames: chef.branchNames || [],
                isBusy,
                availability: isBusy ? "busy" : "available",
                activeOrdersCount,
                canAssign: !isBusy,
            };
        });

        return res.status(200).json({
            success: true,
            message: "Chefs fetched successfully",
            count: result.length,
            availableCount: result.filter((c) => !c.isBusy).length,
            busyCount: result.filter((c) => c.isBusy).length,
            chefs: result,
        });
    } catch (error) {
        console.error("Get kitchen chefs error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch chefs",
        });
    }
};

export default getKitchenChefs;
