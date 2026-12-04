import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    findOwnerOrderOrError,
    assertAssignedRiderAccess,
} from "../../../../utils/restaurantUtils/orderActionAccess.js";
import notifyDeliveryStatusChange from "../../../../utils/restaurantUtils/notifyDeliveryStatus.js";

/**
 * Rider rejects delivery order → back to awaiting_delivery (re-assign)
 * From: delivery_assigned → awaiting_delivery
 */
const riderRejectOrder = async (req, res) => {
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

        if (order.status !== "delivery_assigned") {
            return res.status(400).json({
                success: false,
                message: `Rider can reject only delivery_assigned orders. Current status: ${order.status}`,
            });
        }

        const reason = String(
            req.body?.reason || req.body?.rejectReason || ""
        ).trim();

        if (!reason) {
            return res.status(400).json({
                success: false,
                message: "reason is required (why rider rejected)",
            });
        }

        const now = new Date();

        order.status = "awaiting_delivery";
        order.assignedRiderId = null;
        order.assignedRiderName = "";
        order.riderAssignedAt = null;
        order.deliveryAssignedAt = null;
        order.rejectReason = reason;
        order.rejectedBy = "rider";
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "awaiting_delivery",
                note: `Rider rejected: ${reason} — back to awaiting_delivery for re-assign`,
                at: now,
            },
        ];

        await order.save();

        const result = await notifyDeliveryStatusChange({
            order,
            note: reason,
            extra: { reason, rejectedBy: "rider" },
        });

        return res.status(200).json({
            success: true,
            message:
                "Rider rejected — order back to awaiting_delivery for re-assign",
            nextStep: "delivery_assign",
            nextApi: "PUT /api/restaurant/orders/:orderId/delivery/assign",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Rider reject order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to reject delivery order",
        });
    }
};

export default riderRejectOrder;
