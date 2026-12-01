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
 * Chef accepts kitchen waiting order.
 * Does NOT start preparing yet.
 * Payload: { prepareStartsInMinutes: 15, note?: "" }
 * From: confirmed → kitchen_accepted
 */
const kitchenAcceptOrder = async (req, res) => {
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
                message: `Kitchen can accept only confirmed (waiting) orders. Current status: ${order.status}`,
            });
        }

        const minutesRaw =
            req.body?.prepareStartsInMinutes ??
            req.body?.prepareInMinutes ??
            req.body?.minutes;

        const prepareStartsInMinutes = Number(minutesRaw);

        if (
            !Number.isFinite(prepareStartsInMinutes) ||
            prepareStartsInMinutes < 0
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "prepareStartsInMinutes is required (e.g. 10, 15, 20)",
            });
        }

        const note = String(req.body?.note || "").trim();
        const now = new Date();
        const prepareStartsAt = new Date(
            now.getTime() + prepareStartsInMinutes * 60 * 1000
        );

        order.status = "kitchen_accepted";
        order.kitchenAcceptedAt = now;
        order.prepareStartsInMinutes = prepareStartsInMinutes;
        order.prepareStartsAt = prepareStartsAt;
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "kitchen_accepted",
                note:
                    note ||
                    `Chef accepted. Prepare starts in ${prepareStartsInMinutes} minutes`,
                at: now,
            },
        ];

        await order.save();

        const result = await notifyKitchenStatusChange({
            order,
            note,
            extra: {
                prepareStartsInMinutes,
                prepareStartsAt,
            },
        });

        return res.status(200).json({
            success: true,
            message: `Kitchen accepted order. Prepare will start in ${prepareStartsInMinutes} minutes`,
            nextStep: "preparing",
            nextApi: "PUT /api/restaurant/orders/:orderId/kitchen/preparing",
            prepareStartsInMinutes,
            prepareStartsAt,
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Kitchen accept order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to accept kitchen order",
        });
    }
};

export default kitchenAcceptOrder;
