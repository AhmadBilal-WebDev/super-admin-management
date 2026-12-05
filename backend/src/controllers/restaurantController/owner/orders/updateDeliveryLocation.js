import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    findOwnerOrderOrError,
    assertAssignedRiderAccess,
} from "../../../../utils/restaurantUtils/orderActionAccess.js";
import { updateRiderLocation } from "../../../../utils/restaurantUtils/deliveryTracking.js";

/**
 * REST fallback for rider GPS. Prefer Socket.IO `delivery:location`.
 * PUT /api/restaurant/orders/:orderId/tracking/location
 *
 * Body: { latitude, longitude, heading?, speed?, accuracy?, refreshRoute? }
 */
const updateDeliveryLocation = async (req, res) => {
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

        if (accountType === "staff" && !order.assignedRiderId) {
            return res.status(400).json({
                success: false,
                message: "Order has no assigned rider",
            });
        }

        const result = await updateRiderLocation({
            order,
            latitude: req.body?.latitude ?? req.body?.lat,
            longitude: req.body?.longitude ?? req.body?.lng ?? req.body?.lon,
            heading: req.body?.heading,
            speed: req.body?.speed,
            accuracy: req.body?.accuracy,
            forceRouteRefresh: req.body?.refreshRoute === true,
        });

        if (!result.success) {
            return res.status(result.status || 400).json({
                success: false,
                message: result.message,
            });
        }

        return res.status(200).json({
            success: true,
            message: result.throttled
                ? result.message || "Location throttled"
                : "Location updated",
            throttled: result.throttled === true,
            retryAfterMs: result.retryAfterMs,
            tracking: result.tracking,
        });
    } catch (error) {
        console.error("Update delivery location error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update location",
        });
    }
};

export default updateDeliveryLocation;
