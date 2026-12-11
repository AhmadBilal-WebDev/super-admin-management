import { formatServicePolygon } from "../restaurantUtils/serviceAreaGeo.js";

const formatBranch = (branch) => ({
    id: branch._id,
    bussinessId: branch.bussinessId,
    merchantId: branch.merchantId,
    branchCityName: branch.name,
    slug: branch.slug || "",
    branchCode: branch.branchCode,
    address: branch.address || "",
    country: branch.country || "",
    province: branch.province || "",
    city: branch.city || "",
    district: branch.district || "",
    postalCode: branch.postalCode || "",
    countryCode: branch.countryCode || "",
    branchContactNumber: branch.contactNumber || "",
    branchEmail: branch.email || "",
    branchUsedOtpEmail: branch.otpEmail || "",
    managerName: branch.managerName || "",
    managerContact: branch.managerContact || "",
    openingTime: branch.openingTime || "",
    closingTime: branch.closingTime || "",
    latitude: branch.latitude || "",
    longitude: branch.longitude || "",
    serviceRadiusKm:
        branch.serviceRadiusKm === undefined || branch.serviceRadiusKm === null
            ? null
            : Number(branch.serviceRadiusKm),
    servicePolygon: formatServicePolygon(branch.servicePolygon),
    isActive: branch.isActive !== false,
    createdBy: branch.createdBy || null,
    createdAt: branch.createdAt,
    updatedAt: branch.updatedAt,
});

export default formatBranch;
