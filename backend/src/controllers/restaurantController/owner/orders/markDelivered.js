import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    findOwnerOrderOrError,
    assertAssignedRiderAccess,
} from "../../../../utils/restaurantUtils/orderActionAccess.js";
import notifyDeliveryStatusChange from "../../../../utils/restaurantUtils/notifyDeliveryStatus.js";
import { stopDeliveryTracking } from "../../../../utils/restaurantUtils/deliveryTracking.js";

/**
 * Final step: out_for_delivery → delivered
 * Stops live map tracking for rider + customer.
 */
const markDelivered = async (req, res) => {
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

        if (order.status !== "out_for_delivery") {
            return res.status(400).json({
                success: false,
                message: `Only out_for_delivery orders can be marked delivered. Current status: ${order.status}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "delivered";
        order.deliveredAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "delivered",
                note: note || "Order delivered to customer",
                at: now,
            },
        ];

        await order.save();

        const tracking = await stopDeliveryTracking(order);

        const result = await notifyDeliveryStatusChange({
            order,
            note,
            extra: { tracking },
        });

        return res.status(200).json({
            success: true,
            message: "Order delivered successfully",
            nextStep: "completed",
            order: result?.formattedOrder,
            tracking,
        });
    } catch (error) {
        console.error("Mark delivered error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to mark delivered",
        });
    }
};

export default markDelivered;
