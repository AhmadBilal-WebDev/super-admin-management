import CustomerNotification from "../../../../models/restaurantModels/customerNotification.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";

const markAllCustomerNotificationsRead = async (req, res) => {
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

        const result = await CustomerNotification.updateMany(
            {
                merchantId: merchant._id,
                customerId: customer._id,
                isRead: false,
            },
            {
                $set: {
                    isRead: true,
                    readAt: new Date(),
                },
            }
        );

        return res.status(200).json({
            success: true,
            message: "All notifications marked as read",
            modifiedCount: result.modifiedCount || 0,
            unreadCount: 0,
            bell: {
                unreadCount: 0,
                hasUnread: false,
            },
        });
    } catch (error) {
        console.error("Mark all customer notifications read error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to mark notifications as read",
        });
    }
};

export default markAllCustomerNotificationsRead;
