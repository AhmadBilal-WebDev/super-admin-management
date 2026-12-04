import mongoose from "mongoose";
import Order from "../../models/restaurantModels/order.js";
import { getRestaurantActor } from "./findManageableStaff.js";

const assertOrderBranchAccess = (actor, accountType, order) => {
    if (accountType !== "staff" || actor.accessAllBranches === true) {
        return {};
    }

    const allowedIds = Array.isArray(actor.branchIds) ? actor.branchIds : [];
    const allowed = allowedIds.some(
        (id) => String(id) === String(order.branchId)
    );

    if (!allowed) {
        return {
            error: {
                status: 403,
                message: "You do not have access to this branch order",
            },
        };
    }

    return {};
};

const findOwnerOrderOrError = async (req, orderId) => {
    const { actor, owner, accountType } = getRestaurantActor(req);

    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
        return {
            error: {
                status: 400,
                message: "Valid order id is required",
            },
        };
    }

    const order = await Order.findOne({
        _id: orderId,
        merchantId: owner._id,
    });

    if (!order) {
        return {
            error: {
                status: 404,
                message: "Order not found",
            },
        };
    }

    const access = assertOrderBranchAccess(actor, accountType, order);
    if (access.error) return access;

    return { order, actor, owner, accountType };
};

/**
 * If order is assigned to a chef, only that chef (or owner) can act on kitchen steps.
 */
const assertAssignedChefAccess = (actor, accountType, order) => {
    if (!order.assignedChefId) return {};
    if (accountType === "owner") return {};

    if (
        accountType === "staff" &&
        String(actor._id) === String(order.assignedChefId)
    ) {
        return {};
    }

    return {
        error: {
            status: 403,
            message: `This order is assigned to ${order.assignedChefName || "another chef"}`,
        },
    };
};

/**
 * If order is assigned to a rider, only that rider (or owner) can act on delivery steps.
 */
const assertAssignedRiderAccess = (actor, accountType, order) => {
    if (!order.assignedRiderId) return {};
    if (accountType === "owner") return {};

    if (
        accountType === "staff" &&
        String(actor._id) === String(order.assignedRiderId)
    ) {
        return {};
    }

    return {
        error: {
            status: 403,
            message: `This order is assigned to ${order.assignedRiderName || "another rider"}`,
        },
    };
};

export {
    assertOrderBranchAccess,
    findOwnerOrderOrError,
    assertAssignedChefAccess,
    assertAssignedRiderAccess,
};
