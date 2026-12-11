import { formatCurrencyFields } from "../../constants/superadminConstants/currencies.js";
import { formatCnicDisplay } from "./cnic.js";

const formatMerchant = (merchant) => ({
    id: merchant._id,
    bussinessId: merchant.bussinessId,
    restaurantName: merchant.name,
    slug: merchant.slug || "",
    description: merchant.description || "",
    ownerFirstName: merchant.ownerFirstName,
    ownerLastName: merchant.ownerLastName,
    ownerEmail: merchant.ownerEmail,
    ownerCnic: formatCnicDisplay(merchant.ownerCnic),
    countryCode: merchant.countryCode,
    ownerContactNumber: merchant.contactNumber || "",
    dateOfBirth: merchant.dateOfBirth || null,
    gender: merchant.gender,
    businessType: merchant.businessType,
    businessRegistrationNumber: merchant.businessRegistrationNumber || "",
    ntnNumber: merchant.ntnNumber || "",
    headOfficeMail: merchant.restaurantBusinessEmail || "",
    headOfficeContactNumber:
        merchant.restaurantContactNumber ||
        merchant.secondaryContactNumber ||
        "",
    country: merchant.country,
    province: merchant.province,
    headOfficeCityName: merchant.city || "",
    headOfficeDistrict: merchant.district || "",
    headOfficeAddress: merchant.headAddress || "",
    postalCode: merchant.postalCode || "",
    frontendDomainUrl: merchant.frontendDomainUrl,
    ...formatCurrencyFields(merchant.currency),
    accountStatus: merchant.isActive !== false ? "active" : "inactive",
    isActive: merchant.isActive !== false,
    longitude:
        merchant.longitude === undefined || merchant.longitude === null
            ? null
            : Number(merchant.longitude),
    latitude:
        merchant.latitude === undefined || merchant.latitude === null
            ? null
            : Number(merchant.latitude),
    isOwnerEmailVerified: merchant.isOwnerEmailVerified === true,
    otpExpiresAt: merchant.otpExpiresAt || null,
    createdBy: merchant.createdBy || null,
    createdAt: merchant.createdAt,
    updatedAt: merchant.updatedAt,
});

export default formatMerchant;
