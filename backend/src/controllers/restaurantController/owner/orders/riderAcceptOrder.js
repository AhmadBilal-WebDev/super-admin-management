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
 * Rider accepts delivery zone order → out_for_delivery
 * From: delivery_assigned → out_for_delivery
 */
const riderAcceptOrder = async (req, res) => {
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
                message: `Rider can accept only delivery_assigned orders. Current status: ${order.status}`,
            });
        }

        // If open pool (no rider yet), claiming rider becomes assigned
        if (!order.assignedRiderId && accountType === "staff") {
            order.assignedRiderId = actor._id;
            order.assignedRiderName =
                `${actor.firstName || ""} ${actor.lastName || ""}`.trim() ||
                actor.roleName ||
                "Rider";
            order.riderAssignedAt = new Date();
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "out_for_delivery";
        order.outForDeliveryAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "out_for_delivery",
                note: note || "Rider accepted — out for delivery",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyDeliveryStatusChange({ order, note });

        return res.status(200).json({
            success: true,
            message: "Rider accepted — order out for delivery",
            nextStep: "delivered",
            nextApi: "PUT /api/restaurant/orders/:orderId/delivered",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Rider accept order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to accept delivery order",
        });
    }
};

export default riderAcceptOrder;
