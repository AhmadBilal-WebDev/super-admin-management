import Order from "../../../../models/restaurantModels/order.js";
import Customer from "../../../../models/restaurantModels/customer.js";
import formatOrder from "../../../../utils/restaurantUtils/formatOrder.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
    getRestaurantActor,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { resolveBranchForMerchant } from "../../../../utils/restaurantUtils/catalogScope.js";

/**
 * Kitchen queue: confirmed / preparing orders
 * GET /orders/kitchen
 */
const getKitchenOrders = async (req, res) => {
    try {
        const { actor, owner, accountType } = getRestaurantActor(req);

        const domainCheck = assertOwnerDomain(
            owner,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        // ready stays in kitchen until chef releases to main orders
        const allowedKitchenStatuses = [
            "confirmed",
            "kitchen_accepted",
            "preparing",
            "packing",
            "ready",
        ];

        const statusQuery = req.query.status
            ? String(req.query.status).trim().toLowerCase()
            : "";

        const filter = {
            merchantId: owner._id,
            status:
                statusQuery && allowedKitchenStatuses.includes(statusQuery)
                    ? statusQuery
                    : { $in: allowedKitchenStatuses },
        };

        if (
            accountType === "staff" &&
            actor.accessAllBranches !== true
        ) {
            const allowedIds = Array.isArray(actor.branchIds)
                ? actor.branchIds
                : [];

            if (!allowedIds.length) {
                return res.status(200).json({
                    success: true,
                    message: "Kitchen orders fetched successfully",
                    count: 0,
                    orders: [],
                });
            }

            filter.branchId = { $in: allowedIds };
        }

        // Staff/chef: unassigned orders OR orders assigned to me
        if (accountType === "staff" && actor?._id) {
            filter.$and = [
                ...(filter.$and || []),
                {
                    $or: [
                        { assignedChefId: null },
                        { assignedChefId: { $exists: false } },
                        { assignedChefId: actor._id },
                    ],
                },
            ];
        }

        const branchId = req.query.branchId
            ? String(req.query.branchId).trim()
            : "";
        const branchName = req.query.branchName
            ? String(req.query.branchName).trim()
            : "";

        if (branchId || branchName) {
            const branchResult = await resolveBranchForMerchant(owner, {
                branchId: branchId || undefined,
                branchName: branchName || undefined,
            });

            if (branchResult.error) {
                return res.status(branchResult.error.status).json({
                    success: false,
                    message: branchResult.error.message,
                });
            }

            filter.branchId = branchResult.branch._id;
        }

        const orders = await Order.find(filter).sort({
            kitchenReceivedAt: 1,
            confirmedAt: 1,
            createdAt: 1,
        });

        const customerIds = [
            ...new Set(
                orders
                    .map((order) => String(order.customerId || ""))
                    .filter(Boolean)
            ),
        ];

        const customers = customerIds.length
            ? await Customer.find({
                  _id: { $in: customerIds },
                  merchantId: owner._id,
              }).select(
                  "name email gender countryCode contactNumber profilePitcher branchId isActive isVerified"
              )
            : [];

        const customerMap = new Map(
            customers.map((customer) => [String(customer._id), customer])
        );

        return res.status(200).json({
            success: true,
            message: "Kitchen orders fetched successfully",
            count: orders.length,
            orders: orders.map((order) =>
                formatOrder(
                    order,
                    customerMap.get(String(order.customerId)) || null
                )
            ),
        });
    } catch (error) {
        console.error("Get kitchen orders error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch kitchen orders",
        });
    }
};

export default getKitchenOrders;
