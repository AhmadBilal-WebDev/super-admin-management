import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    findOwnerOrderOrError,
    assertAssignedChefAccess,
} from "../../../../utils/restaurantUtils/orderActionAccess.js";
import notifyKitchenStatusChange from "../../../../utils/restaurantUtils/notifyKitchenStatus.js";

/**
 * Chef moves ready order from kitchen → main/back order section
 * From: ready → awaiting_delivery
 * After this, assigned chef becomes available (busy cleared)
 */
const kitchenReleaseOrder = async (req, res) => {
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

        const chefAccess = assertAssignedChefAccess(actor, accountType, order);
        if (chefAccess.error) {
            return res.status(chefAccess.error.status).json({
                success: false,
                message: chefAccess.error.message,
            });
        }

        if (order.status !== "ready") {
            return res.status(400).json({
                success: false,
                message: `Only ready kitchen orders can be moved back to orders section. Current status: ${order.status}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "awaiting_delivery";
        order.releasedFromKitchenAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "awaiting_delivery",
                note:
                    note ||
                    "Released from kitchen to main orders — ready for rider assign",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({ order, note });

        return res.status(200).json({
            success: true,
            message:
                "Order moved to main orders section. Chef is now available. Assign rider next",
            nextStep: "delivery_assign",
            nextApi: "PUT /api/restaurant/orders/:orderId/delivery/assign",
            chefAvailable: true,
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Kitchen release order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to release order from kitchen",
        });
    }
};

export default kitchenReleaseOrder;
