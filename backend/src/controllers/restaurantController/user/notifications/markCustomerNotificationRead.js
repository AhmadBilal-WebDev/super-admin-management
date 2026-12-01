import mongoose from "mongoose";
import CustomerNotification from "../../../../models/restaurantModels/customerNotification.js";
import formatCustomerNotification from "../../../../utils/restaurantUtils/formatCustomerNotification.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";

const markCustomerNotificationRead = async (req, res) => {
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

        const notificationId = req.params.notificationId || req.params.id;

        if (!notificationId || !mongoose.Types.ObjectId.isValid(notificationId)) {
            return res.status(400).json({
                success: false,
                message: "Valid notification id is required",
            });
        }

        const notification = await CustomerNotification.findOneAndUpdate(
            {
                _id: notificationId,
                merchantId: merchant._id,
                customerId: customer._id,
            },
            {
                $set: {
                    isRead: true,
                    readAt: new Date(),
                },
            },
            { new: true }
        );

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found",
            });
        }

        const unreadCount = await CustomerNotification.countDocuments({
            merchantId: merchant._id,
            customerId: customer._id,
            isRead: false,
        });

        return res.status(200).json({
            success: true,
            message: "Notification marked as read",
            unreadCount,
            bell: {
                unreadCount,
                hasUnread: unreadCount > 0,
            },
            notification: formatCustomerNotification(notification),
        });
    } catch (error) {
        console.error("Mark customer notification read error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to mark notification as read",
        });
    }
};

export default markCustomerNotificationRead;
