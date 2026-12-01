import mongoose from "mongoose";
import Staff from "../../../../models/restaurantModels/staff.js";
import Order from "../../../../models/restaurantModels/order.js";
import Customer from "../../../../models/restaurantModels/customer.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { findOwnerOrderOrError } from "../../../../utils/restaurantUtils/orderActionAccess.js";
import { notifyOrderConfirmed } from "../../../../utils/restaurantUtils/notifyOrderDecision.js";
import formatOrder from "../../../../utils/restaurantUtils/formatOrder.js";

const BUSY_STATUSES = [
    "confirmed",
    "kitchen_accepted",
    "preparing",
    "packing",
    "ready",
];

/**
 * Confirm pending order → kitchen
 * Optional assign to a specific chef:
 * { assignedChefId, note }
 * If no assignedChefId → all kitchen (same as before)
 */
const confirmOrder = async (req, res) => {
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

        const { order, owner } = found;

        if (order.status !== "pending") {
            return res.status(400).json({
                success: false,
                message: `Only pending orders can be confirmed. Current status: ${order.status}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const assignedChefIdRaw =
            req.body?.assignedChefId ||
            req.body?.chefId ||
            req.body?.assignToChefId ||
            "";

        let assignedChef = null;

        if (assignedChefIdRaw) {
            if (!mongoose.Types.ObjectId.isValid(String(assignedChefIdRaw))) {
                return res.status(400).json({
                    success: false,
                    message: "Valid assignedChefId is required",
                });
            }

            assignedChef = await Staff.findOne({
                _id: assignedChefIdRaw,
                merchantId: owner._id,
                isActive: true,
            }).select(
                "firstName lastName roleName accessAllBranches branchIds isActive"
            );

            if (!assignedChef) {
                return res.status(404).json({
                    success: false,
                    message: "Chef/staff not found or inactive",
                });
            }

            // Branch access check when chef is branch-limited
            if (
                assignedChef.accessAllBranches !== true &&
                order.branchId &&
                !(assignedChef.branchIds || []).some(
                    (id) => String(id) === String(order.branchId)
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "This chef does not belong to the order branch",
                });
            }

            const activeCount = await Order.countDocuments({
                merchantId: owner._id,
                assignedChefId: assignedChef._id,
                status: { $in: BUSY_STATUSES },
            });

            if (activeCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: "This chef is currently busy with other orders",
                    chefStatus: {
                        id: assignedChef._id,
                        isBusy: true,
                        availability: "busy",
                        activeOrdersCount: activeCount,
                    },
                });
            }
        }

        const now = new Date();
        const chefName = assignedChef
            ? `${assignedChef.firstName || ""} ${assignedChef.lastName || ""}`.trim()
            : "";

        order.status = "confirmed";
        order.confirmedAt = now;
        order.kitchenReceivedAt = now;

        if (assignedChef) {
            order.assignedChefId = assignedChef._id;
            order.assignedChefName = chefName;
            order.assignedAt = now;
        } else {
            order.assignedChefId = null;
            order.assignedChefName = "";
            order.assignedAt = null;
        }

        const historyNote = assignedChef
            ? note ||
              `Order confirmed and assigned to chef ${chefName}`
            : note || "Order confirmed and sent to kitchen (unassigned)";

        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "confirmed",
                note: historyNote,
                at: now,
            },
        ];

        await order.save();

        const { formattedOrder } = await notifyOrderConfirmed({ order, note });

        const customer = await Customer.findById(order.customerId).select(
            "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
        );

        return res.status(200).json({
            success: true,
            message: assignedChef
                ? `Order confirmed and assigned to ${chefName}`
                : "Order confirmed and sent to kitchen",
            nextStep: "kitchen",
            assigned: Boolean(assignedChef),
            assignedChef: assignedChef
                ? {
                      id: assignedChef._id,
                      name: chefName,
                      roleName: assignedChef.roleName || "",
                  }
                : null,
            order: formattedOrder || formatOrder(order, customer),
        });
    } catch (error) {
        console.error("Confirm order error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to confirm order",
        });
    }
};

export default confirmOrder;
