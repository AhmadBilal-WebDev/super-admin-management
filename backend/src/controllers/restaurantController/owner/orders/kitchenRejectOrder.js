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
 * Chef rejects kitchen waiting order (e.g. items not available)
 * From: confirmed → rejected
 * Payload: { reason: "Chicken not available" }
 */
const kitchenRejectOrder = async (req, res) => {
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

        if (order.status !== "confirmed") {
            return res.status(400).json({
                success: false,
                message: `Kitchen can reject only confirmed (waiting) orders. Current status: ${order.status}`,
            });
        }

        const reason = String(
            req.body?.reason || req.body?.rejectReason || ""
        ).trim();

        if (!reason) {
            return res.status(400).json({
                success: false,
                message: "reason is required (why kitchen rejected)",
            });
        }

        const now = new Date();

        order.status = "rejected";
        order.rejectedAt = now;
        order.rejectReason = reason;
        order.rejectedBy = "kitchen";
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "rejected",
                note: `Kitchen rejected: ${reason}`,
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({
            order,
            note: reason,
            extra: { reason, rejectedBy: "kitchen" },
        });

        return res.status(200).json({
            success: true,
            message: "Kitchen rejected order",
            nextStep: "none",
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Kitchen reject order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to reject kitchen order",
        });
    }
};

export default kitchenRejectOrder;
