import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { findOwnerOrderOrError } from "../../../../utils/restaurantUtils/orderActionAccess.js";
import notifyKitchenStatusChange from "../../../../utils/restaurantUtils/notifyKitchenStatus.js";

/**
 * After ready → out_for_delivery
 * From: ready → out_for_delivery
 */
const markOutForDelivery = async (req, res) => {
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

        const { order } = found;

        if (order.status !== "ready") {
            return res.status(400).json({
                success: false,
                message: `Only ready orders can go out for delivery. Current status: ${order.status}`,
            });
        }

        if (order.orderMode && order.orderMode !== "delivery") {
            return res.status(400).json({
                success: false,
                message: `out_for_delivery is only for delivery orders. This order mode is ${order.orderMode}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "out_for_delivery";
        order.outForDeliveryAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "out_for_delivery",
                note: note || "Order out for delivery",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({ order, note });

        return res.status(200).json({
            success: true,
            message: "Order is out for delivery",
            nextStep: "delivered",
            nextApi: "PUT /api/restaurant/orders/:orderId/delivered",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Mark out for delivery error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to mark out for delivery",
        });
    }
};

export default markOutForDelivery;
