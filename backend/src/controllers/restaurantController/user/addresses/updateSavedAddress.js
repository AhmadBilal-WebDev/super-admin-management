import mongoose from "mongoose";
import Customer from "../../../../models/restaurantModels/customer.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    prepareSavedAddressInput,
    clearOtherDefaults,
} from "../../../../utils/restaurantUtils/savedAddressHelpers.js";
import {
    formatSavedAddress,
    formatSavedAddresses,
} from "../../../../utils/restaurantUtils/formatSavedAddress.js";

/**
 * PUT /api/restaurant/user/addresses/:addressId
 */
const updateSavedAddress = async (req, res) => {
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

        const prepared = await prepareSavedAddressInput({
            merchant,
            body: req.body || {},
            partial: true,
        });

        if (prepared.error) {
            return res.status(prepared.error.status).json({
                success: false,
                message: prepared.error.message,
            });
        }

        Object.assign(address, prepared.fields);

        if (prepared.fields.isDefault === true) {
            clearOtherDefaults(customer, address._id);
            address.isDefault = true;
        }

        await customer.save();

        return res.status(200).json({
            success: true,
            message: "Address updated successfully",
            address: formatSavedAddress(address),
            addresses: formatSavedAddresses(customer.savedAddresses),
            count: customer.savedAddresses.length,
        });
    } catch (error) {
        console.error("Update saved address error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update address",
        });
    }
};

export default updateSavedAddress;
