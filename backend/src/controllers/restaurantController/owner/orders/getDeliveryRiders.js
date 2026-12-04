import Staff from "../../../../models/restaurantModels/staff.js";
import Order from "../../../../models/restaurantModels/order.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
    getRestaurantActor,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";

const BUSY_STATUSES = ["delivery_assigned", "out_for_delivery"];

const isRiderRole = (roleName = "") =>
    /rider|delivery|driver|courier/i.test(String(roleName || "").trim());

/**
 * List riders with busy/available for assign-after-ready UI
 * GET /orders/riders
 */
const getDeliveryRiders = async (req, res) => {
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
        const allStaff =
            String(req.query.allStaff || "").toLowerCase() === "true";

        const staffList = await Staff.find({
            merchantId: owner._id,
            isActive: true,
        })
            .select(
                "firstName lastName roleName profilePitcher email contactNumber countryCode accessAllBranches branchIds branchNames isActive"
            )
            .sort({ firstName: 1, lastName: 1 });

        let riders = allStaff
            ? staffList
            : staffList.filter((s) => isRiderRole(s.roleName));

        if (branchId) {
            riders = riders.filter((rider) => {
                if (rider.accessAllBranches === true) return true;
                return (rider.branchIds || []).some(
                    (id) => String(id) === String(branchId)
                );
            });
        }

        const riderIds = riders.map((r) => r._id);

        const busyAgg = riderIds.length
            ? await Order.aggregate([
                  {
                      $match: {
                          merchantId: owner._id,
                          assignedRiderId: { $in: riderIds },
                          status: { $in: BUSY_STATUSES },
                      },
                  },
                  {
                      $group: {
                          _id: "$assignedRiderId",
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

        const result = riders.map((rider) => {
            const activeOrdersCount = busyMap.get(String(rider._id)) || 0;
            const isBusy = activeOrdersCount > 0;

            return {
                id: rider._id,
                name: `${rider.firstName || ""} ${rider.lastName || ""}`.trim(),
                firstName: rider.firstName || "",
                lastName: rider.lastName || "",
                roleName: rider.roleName || "",
                profilePitcher: rider.profilePitcher || "",
                email: rider.email || "",
                countryCode: rider.countryCode || "",
                contactNumber: rider.contactNumber || "",
                accessAllBranches: rider.accessAllBranches === true,
                branchIds: rider.branchIds || [],
                branchNames: rider.branchNames || [],
                isBusy,
                availability: isBusy ? "busy" : "available",
                activeOrdersCount,
                canAssign: !isBusy,
            };
        });

        return res.status(200).json({
            success: true,
            message: "Riders fetched successfully",
            count: result.length,
            availableCount: result.filter((r) => !r.isBusy).length,
            busyCount: result.filter((r) => r.isBusy).length,
            riders: result,
        });
    } catch (error) {
        console.error("Get delivery riders error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch riders",
        });
    }
};

export default getDeliveryRiders;
