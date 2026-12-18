import { resolveBranchForMerchant } from "./catalogScope.js";

const isValidCoord = (value) => {
    const num = Number(value);
    return Number.isFinite(num);
};

/**
 * Validate + normalize create/update address body.
 * Resolves branch for this merchant.
 */
const prepareSavedAddressInput = async ({
    merchant,
    body = {},
    partial = false,
}) => {
    let branch = null;
    const branchId = body.branchId;
    const branchName = body.branchName;

    if (!partial || branchId !== undefined || branchName !== undefined) {
        if (!branchId && !branchName) {
            return {
                error: {
                    status: 400,
                    message: "branchId or branchName is required",
                },
            };
        }

        const branchResult = await resolveBranchForMerchant(merchant, {
            branchId,
            branchName,
        });

        if (branchResult.error) {
            return { error: branchResult.error };
        }

        if (branchResult.branch.isActive === false) {
            return {
                error: {
                    status: 400,
                    message: "This branch is inactive",
                },
            };
        }

        branch = branchResult.branch;
    }

    const latitude =
        body.latitude !== undefined ? String(body.latitude).trim() : undefined;
    const longitude =
        body.longitude !== undefined
            ? String(body.longitude).trim()
            : undefined;

    if (!partial) {
        if (!latitude || !longitude) {
            return {
                error: {
                    status: 400,
                    message: "latitude and longitude are required",
                },
            };
        }
    }

    if (latitude !== undefined && latitude !== "" && !isValidCoord(latitude)) {
        return {
            error: { status: 400, message: "Invalid latitude" },
        };
    }
    if (
        longitude !== undefined &&
        longitude !== "" &&
        !isValidCoord(longitude)
    ) {
        return {
            error: { status: 400, message: "Invalid longitude" },
        };
    }

    const selectedArea =
        body.selectedArea !== undefined
            ? String(body.selectedArea || "").trim()
            : undefined;
    const locationLabel =
        body.locationLabel !== undefined
            ? String(body.locationLabel || "").trim()
            : undefined;

    if (!partial) {
        if (!selectedArea && !locationLabel) {
            return {
                error: {
                    status: 400,
                    message: "selectedArea or locationLabel is required",
                },
            };
        }
    }

    const fields = {};

    if (branch) {
        fields.branchId = branch._id;
        fields.branchName = String(body.branchName || branch.name || "").trim();
    }

    if (latitude !== undefined) fields.latitude = latitude;
    if (longitude !== undefined) fields.longitude = longitude;

    if (selectedArea !== undefined) fields.selectedArea = selectedArea;
    if (locationLabel !== undefined) {
        fields.locationLabel = locationLabel;
    } else if (!partial && selectedArea) {
        fields.locationLabel = selectedArea;
    }

    if (body.deliveryAddress !== undefined) {
        fields.deliveryAddress = String(body.deliveryAddress || "").trim();
    } else if (!partial) {
        fields.deliveryAddress = String(
            locationLabel || selectedArea || ""
        ).trim();
    }

    if (body.label !== undefined) {
        fields.label = String(body.label || "").trim();
    }
    if (body.notes !== undefined) {
        fields.notes = String(body.notes || "").trim();
    }
    if (body.isDefault !== undefined) {
        fields.isDefault =
            body.isDefault === true ||
            String(body.isDefault).toLowerCase() === "true";
    }

    return { fields, branch };
};

const clearOtherDefaults = (customer, keepId = null) => {
    for (const addr of customer.savedAddresses || []) {
        if (keepId && String(addr._id) === String(keepId)) continue;
        addr.isDefault = false;
    }
};

export { isValidCoord, prepareSavedAddressInput, clearOtherDefaults };
export default prepareSavedAddressInput;
