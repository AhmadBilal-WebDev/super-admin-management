import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { findOwnerOrderOrError } from "../../../../utils/restaurantUtils/orderActionAccess.js";
import { notifyOrderRejected } from "../../../../utils/restaurantUtils/notifyOrderDecision.js";
import formatOrder from "../../../../utils/restaurantUtils/formatOrder.js";
import Customer from "../../../../models/restaurantModels/customer.js";

/**
 * Reject pending order → stays rejected (does not go to kitchen)
 * Real-time: customer + owner dashboard
 */
const rejectOrder = async (req, res) => {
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

        if (order.status !== "pending") {
            return res.status(400).json({
                success: false,
                message: `Only pending orders can be rejected. Current status: ${order.status}`,
            });
        }

        const reason = String(
            req.body?.reason || req.body?.rejectReason || ""
        ).trim();

        if (!reason) {
            return res.status(400).json({
                success: false,
                message: "reject reason is required",
            });
        }

        const now = new Date();

        order.status = "rejected";
        order.rejectedAt = now;
        order.rejectReason = reason;
        order.rejectedBy = "owner";
        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "rejected",
                note: reason,
                at: now,
            },
        ];

        await order.save();

        const { formattedOrder } = await notifyOrderRejected({ order, reason });

        const customer = await Customer.findById(order.customerId).select(
            "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
        );

        return res.status(200).json({
            success: true,
            message: "Order rejected",
            nextStep: "none",
            order: formattedOrder || formatOrder(order, customer),
        });
    } catch (error) {
        console.error("Reject order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to reject order",
        });
    }
};

export default rejectOrder;
