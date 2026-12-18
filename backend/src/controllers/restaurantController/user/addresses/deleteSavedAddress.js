import mongoose from "mongoose";
import Customer from "../../../../models/restaurantModels/customer.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import { formatSavedAddresses } from "../../../../utils/restaurantUtils/formatSavedAddress.js";

/**
 * DELETE /api/restaurant/user/addresses/:addressId
 */
const deleteSavedAddress = async (req, res) => {
    try {
        const merchant = req.merchant;
        const addressId = req.params.addressId || req.params.id;

        if (!addressId || !mongoose.Types.ObjectId.isValid(addressId)) {
            return res.status(400).json({
                success: false,
                message: "Valid address id is required",
            });
        }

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

        const customer = await Customer.findById(req.customer._id);
        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found",
            });
        }

        const address = customer.savedAddresses.id(addressId);
        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found",
            });
        }

        const wasDefault = address.isDefault === true;
        address.deleteOne();

        // If default deleted, promote newest remaining
        if (wasDefault && customer.savedAddresses.length) {
            const next = customer.savedAddresses[customer.savedAddresses.length - 1];
            next.isDefault = true;
        }

        await customer.save();

        return res.status(200).json({
            success: true,
            message: "Address deleted successfully",
            addresses: formatSavedAddresses(customer.savedAddresses),
            count: customer.savedAddresses.length,
        });
    } catch (error) {
        console.error("Delete saved address error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to delete address",
        });
    }
};

export default deleteSavedAddress;
