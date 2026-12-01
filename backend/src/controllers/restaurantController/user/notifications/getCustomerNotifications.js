import CustomerNotification from "../../../../models/restaurantModels/customerNotification.js";
import formatCustomerNotification from "../../../../utils/restaurantUtils/formatCustomerNotification.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";

const getCustomerNotifications = async (req, res) => {
    try {
        const customer = req.customer;
        const merchant = req.merchant;

        const domainCheck = assertOwnerDomain(
            merchant,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        const filter = {
            merchantId: merchant._id,
            customerId: customer._id,
        };

        if (req.query.isRead !== undefined) {
            const raw = String(req.query.isRead).trim().toLowerCase();
            if (["true", "1"].includes(raw)) filter.isRead = true;
            if (["false", "0"].includes(raw)) filter.isRead = false;
        }

        const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

        const [notifications, unreadCount] = await Promise.all([
            CustomerNotification.find(filter)
                .sort({ createdAt: -1 })
                .limit(limit),
            CustomerNotification.countDocuments({
                ...filter,
                isRead: false,
            }),
        ]);

        return res.status(200).json({
            success: true,
            message: "Notifications fetched successfully",
            unreadCount,
            count: notifications.length,
            bell: {
                unreadCount,
                hasUnread: unreadCount > 0,
            },
            notifications: notifications.map(formatCustomerNotification),
        });
    } catch (error) {
        console.error("Get customer notifications error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch notifications",
        });
    }
};

export default getCustomerNotifications;
