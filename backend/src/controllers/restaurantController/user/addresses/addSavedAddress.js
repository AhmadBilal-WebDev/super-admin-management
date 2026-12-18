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

const MAX_SAVED_ADDRESSES = 20;

/**
 * POST /api/restaurant/user/addresses
 * Save a delivery/location address for the logged-in customer.
 */
const addSavedAddress = async (req, res) => {
    try {
        const merchant = req.merchant;
        const customer = await Customer.findById(req.customer._id);

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found",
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

        if ((customer.savedAddresses || []).length >= MAX_SAVED_ADDRESSES) {
            return res.status(400).json({
                success: false,
                message: `You can save up to ${MAX_SAVED_ADDRESSES} addresses`,
            });
        }

        const prepared = await prepareSavedAddressInput({
            merchant,
            body: req.body || {},
            partial: false,
        });

        if (prepared.error) {
            return res.status(prepared.error.status).json({
                success: false,
                message: prepared.error.message,
            });
        }

        const makeDefault =
            prepared.fields.isDefault === true ||
            !(customer.savedAddresses || []).length;

        if (makeDefault) {
            clearOtherDefaults(customer);
            prepared.fields.isDefault = true;
        } else {
            prepared.fields.isDefault = false;
        }

        customer.savedAddresses.push(prepared.fields);
        await customer.save();

        const created =
            customer.savedAddresses[customer.savedAddresses.length - 1];

        return res.status(201).json({
            success: true,
            message: "Address saved successfully",
            address: formatSavedAddress(created),
            addresses: formatSavedAddresses(customer.savedAddresses),
            count: customer.savedAddresses.length,
        });
    } catch (error) {
        console.error("Add saved address error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to save address",
        });
    }
};

export default addSavedAddress;
