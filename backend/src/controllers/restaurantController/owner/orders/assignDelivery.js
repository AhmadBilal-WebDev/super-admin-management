import mongoose from "mongoose";
import Staff from "../../../../models/restaurantModels/staff.js";
import Order from "../../../../models/restaurantModels/order.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { findOwnerOrderOrError } from "../../../../utils/restaurantUtils/orderActionAccess.js";
import notifyDeliveryStatusChange from "../../../../utils/restaurantUtils/notifyDeliveryStatus.js";

const BUSY_STATUSES = ["delivery_assigned", "out_for_delivery"];

/**
 * After kitchen ready → send to delivery zone
 * Optional assign specific rider (like chef assign)
 * From: ready → delivery_assigned
 *
 * Body: { assignedRiderId?: "", note?: "" }
 */
const assignDelivery = async (req, res) => {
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

        if (order.status !== "awaiting_delivery") {
            return res.status(400).json({
                success: false,
                message: `Only awaiting_delivery orders can be sent to delivery (release from kitchen first). Current status: ${order.status}`,
            });
        }

        if (order.orderMode && order.orderMode !== "delivery") {
            return res.status(400).json({
                success: false,
                message: `Delivery assign is only for delivery orders. This order mode is ${order.orderMode}`,
            });
        }

        const note = String(req.body?.note || "").trim();
        const assignedRiderIdRaw =
            req.body?.assignedRiderId ||
            req.body?.riderId ||
            req.body?.assignToRiderId ||
            "";

        let assignedRider = null;

        if (assignedRiderIdRaw) {
            if (!mongoose.Types.ObjectId.isValid(String(assignedRiderIdRaw))) {
                return res.status(400).json({
                    success: false,
                    message: "Valid assignedRiderId is required",
                });
            }

            assignedRider = await Staff.findOne({
                _id: assignedRiderIdRaw,
                merchantId: owner._id,
                isActive: true,
            }).select(
                "firstName lastName roleName accessAllBranches branchIds isActive"
            );

            if (!assignedRider) {
                return res.status(404).json({
                    success: false,
                    message: "Rider/staff not found or inactive",
                });
            }

            if (
                assignedRider.accessAllBranches !== true &&
                order.branchId &&
                !(assignedRider.branchIds || []).some(
                    (id) => String(id) === String(order.branchId)
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "This rider does not belong to the order branch",
                });
            }

            const activeCount = await Order.countDocuments({
                merchantId: owner._id,
                assignedRiderId: assignedRider._id,
                status: { $in: BUSY_STATUSES },
            });

            if (activeCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: "This rider is currently busy with other orders",
                    riderStatus: {
                        id: assignedRider._id,
                        isBusy: true,
                        availability: "busy",
                        activeOrdersCount: activeCount,
                    },
                });
            }
        }

        const now = new Date();
        const riderName = assignedRider
            ? `${assignedRider.firstName || ""} ${assignedRider.lastName || ""}`.trim()
            : "";

        order.status = "delivery_assigned";
        order.deliveryAssignedAt = now;

        if (assignedRider) {
            order.assignedRiderId = assignedRider._id;
            order.assignedRiderName = riderName;
            order.riderAssignedAt = now;
        } else {
            order.assignedRiderId = null;
            order.assignedRiderName = "";
            order.riderAssignedAt = null;
        }

        order.statusHistory = [
            ...(order.statusHistory || []),
            {
                status: "delivery_assigned",
                note: assignedRider
                    ? note || `Sent to delivery — assigned to ${riderName}`
                    : note || "Sent to open delivery zone",
                at: now,
            },
        ];

        await order.save();

        const result = await notifyDeliveryStatusChange({
            order,
            note,
            extra: {
                assignedRiderId: order.assignedRiderId,
                assignedRiderName: order.assignedRiderName,
            },
        });

        return res.status(200).json({
            success: true,
            message: assignedRider
                ? `Order assigned to rider ${riderName}`
                : "Order sent to open delivery zone",
            nextStep: "out_for_delivery",
            nextApi: "PUT /api/restaurant/orders/:orderId/delivery/accept",
            assigned: Boolean(assignedRider),
            assignedRider: assignedRider
                ? {
                      id: assignedRider._id,
                      name: riderName,
                      roleName: assignedRider.roleName || "",
                  }
                : null,
            order: result?.formattedOrder,
        });
    } catch (error) {
        console.error("Assign delivery error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to assign delivery",
        });
    }
};

export default assignDelivery;
