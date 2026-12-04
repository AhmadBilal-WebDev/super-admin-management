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
 * After packing → ready
 * From: packing → ready
 */
const kitchenMarkReady = async (req, res) => {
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

        if (order.status !== "packing") {
            return res.status(400).json({
                success: false,
                message: `Only packing orders can be marked ready. Current status: ${order.status}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "ready";
        order.readyAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "ready",
                note: note || "Order ready for delivery",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({ order, note });

        return res.status(200).json({
            success: true,
            message:
                "Order marked ready in kitchen. Send it back to main orders section when ready to assign rider",
            nextStep: "kitchen_release",
            nextApi: "PUT /api/restaurant/orders/:orderId/kitchen/release",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Kitchen mark ready error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to mark order ready",
        });
    }
};

export default kitchenMarkReady;
