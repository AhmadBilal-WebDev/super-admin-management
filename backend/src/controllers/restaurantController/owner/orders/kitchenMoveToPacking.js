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
 * After preparing done → packing
 * From: preparing → packing
 */
const kitchenMoveToPacking = async (req, res) => {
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

        if (order.status !== "preparing") {
            return res.status(400).json({
                success: false,
                message: `Only preparing orders can move to packing. Current status: ${order.status}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();

        order.status = "packing";
        order.packingAt = now;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "packing",
                note: note || "Order moved to packing",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({ order, note });

        return res.status(200).json({
            success: true,
            message: "Order moved to packing",
            nextStep: "ready",
            nextApi: "PUT /api/restaurant/orders/:orderId/kitchen/ready",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Kitchen move to packing error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to move order to packing",
        });
    }
};

export default kitchenMoveToPacking;
