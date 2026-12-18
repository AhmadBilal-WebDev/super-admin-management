const formatSavedAddress = (address) => {
    if (!address) return null;

    return {
        id: address._id,
        branchId: address.branchId || null,
        branchName: address.branchName || "",
        latitude: address.latitude || "",
        longitude: address.longitude || "",
        selectedArea: address.selectedArea || "",
        locationLabel: address.locationLabel || address.selectedArea || "",
        deliveryAddress: address.deliveryAddress || "",
        label: address.label || "",
        notes: address.notes || "",
        isDefault: address.isDefault === true,
        createdAt: address.createdAt || null,
        updatedAt: address.updatedAt || null,
    };
};

const formatSavedAddresses = (addresses = []) =>
    (Array.isArray(addresses) ? addresses : []).map(formatSavedAddress);

export { formatSavedAddress, formatSavedAddresses };
export default formatSavedAddress;
