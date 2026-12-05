import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    findOwnerOrderOrError,
    assertAssignedRiderAccess,
} from "../../../../utils/restaurantUtils/orderActionAccess.js";
import { buildTrackingPayload } from "../../../../utils/restaurantUtils/deliveryTracking.js";

/**
 * Rider/owner snapshot for live map (use Socket for live updates).
 * GET /api/restaurant/orders/:orderId/tracking
 */
const getDeliveryTracking = async (req, res) => {
    try {
        const domainCheck = assertOwnerDomain(
            req.owner,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        const orderId = req.params.orderId || req.params.id;
        const found = await findOwnerOrderOrError(req, orderId);

        if (found.error) {
            return res.status(found.error.status).json({
                success: false,
                message: found.error.message,
            });
        }

        const { order, actor, accountType } = found;

        const riderAccess = assertAssignedRiderAccess(
            actor,
            accountType,
            order
        );
        if (riderAccess.error) {
            return res.status(riderAccess.error.status).json({
                success: false,
                message: riderAccess.error.message,
            });
        }

        if (order.orderMode !== "delivery") {
            return res.status(400).json({
                success: false,
                message: "Tracking is only for delivery orders",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Delivery tracking fetched",
            tracking: buildTrackingPayload(order),
        });
    } catch (error) {
        console.error("Get delivery tracking error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch tracking",
        });
    }
};

export default getDeliveryTracking;
