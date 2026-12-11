import Merchant from "../../../models/superadminModels/bussiness/merchant.js";
import formatMerchant from "../../../utils/superadminUtils/formatMerchant.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import findMerchant from "../../../utils/superadminUtils/findMerchant.js";
import hasSidebarButton from "../../../utils/superadminUtils/hasSidebarButton.js";
import { getSidebarForUser } from "../../../constants/superadminConstants/sidebarCatalog.js";
import {
    isValidEmail,
    isValidUrl,
    normalizeDomainUrl,
    parseDateOfBirth,
    parseAccountStatus,
    parseMerchantRequestBody,
    resolveMerchantBody,
    normalizeCnic,
    isValidCnic,
    toBussinessSlug,
    normalizeCurrencyCode,
    CURRENCY_CODES,
} from "../../../utils/superadminUtils/merchantPayload.js";
const updateMerchant = async (req, res) => {
    try {
        if (!hasSidebarButton(req.user, "merchantdirectory", "createbussiness")) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to update a merchant",
            });
        }

        const parentBussiness = await findBussiness(req.params.bussinessId);

        if (!parentBussiness) {
            return res.status(404).json({
                success: false,
                message: "Business category not found",
            });
        }

        const merchant = await findMerchant(
            req.params.merchantId,
            parentBussiness._id
        );

        if (!merchant) {
            return res.status(404).json({
                success: false,
                message: "Merchant not found in this business category",
            });
        }

        let raw;
        try {
            raw = parseMerchantRequestBody(req.body || {});
        } catch (parseError) {
            return res.status(parseError.status || 400).json({
                success: false,
                message: parseError.message || "Invalid request body",
            });
        }

        const body = resolveMerchantBody(raw);
        const update = {};

        const nameProvided =
            raw.restaurantName !== undefined || raw.name !== undefined;
        if (nameProvided) {
            const trimmedName = String(body.restaurantName || "").trim();

            if (!trimmedName) {
                return res.status(400).json({
                    success: false,
                    message: "restaurantName is required",
                });
            }

            const nameKey = trimmedName.toLowerCase();
            const slug = toBussinessSlug(trimmedName);

            if (!slug) {
                return res.status(400).json({
                    success: false,
                    message: "Restaurant name must contain letters or numbers",
                });
            }

            const existingInCategory = await Merchant.findOne({
                bussinessId: parentBussiness._id,
                _id: { $ne: merchant._id },
                $or: [{ nameKey }, { slug }],
            });

            if (existingInCategory) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Restaurant name already exists in this business category",
                });
            }

            update.name = trimmedName;
            update.nameKey = nameKey;
            update.slug = slug;
        }

        if (raw.ownerFirstName !== undefined) {
            update.ownerFirstName = String(raw.ownerFirstName).trim();
        }

        if (raw.ownerLastName !== undefined) {
            update.ownerLastName = String(raw.ownerLastName).trim();
        }

        if (
            raw.description !== undefined ||
            raw.restaurantDescription !== undefined
        ) {
            update.description = String(body.description || "").trim();
        }

        if (raw.ownerEmail !== undefined) {
            const normalizedEmail = String(raw.ownerEmail).toLowerCase().trim();

            if (!isValidEmail(normalizedEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid owner email",
                });
            }

            const existingEmail = await Merchant.findOne({
                ownerEmail: normalizedEmail,
                _id: { $ne: merchant._id },
            });

            if (existingEmail) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Owner email is already registered for another merchant",
                });
            }

            update.ownerEmail = normalizedEmail;
        }

        if (raw.ownerCnic !== undefined) {
            const normalizedCnic = normalizeCnic(raw.ownerCnic);

            if (!isValidCnic(normalizedCnic)) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Owner CNIC must be a valid 13-digit number (dashes allowed)",
                });
            }

            const existingCnic = await Merchant.findOne({
                ownerCnic: normalizedCnic,
                _id: { $ne: merchant._id },
            });

            if (existingCnic) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Owner CNIC is already registered for another merchant",
                });
            }

            update.ownerCnic = normalizedCnic;
        }

        if (raw.frontendDomainUrl !== undefined) {
            const normalizedDomainUrl = normalizeDomainUrl(
                raw.frontendDomainUrl
            );

            if (!isValidUrl(normalizedDomainUrl)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid frontend domain URL",
                });
            }

            const existingDomain = await Merchant.findOne({
                frontendDomainUrl: normalizedDomainUrl,
                _id: { $ne: merchant._id },
            });

            if (existingDomain) {
                return res.status(409).json({
                    success: false,
                    message: "Frontend domain URL is already in use",
                });
            }

            update.frontendDomainUrl = normalizedDomainUrl;
        }

        if (raw.gender !== undefined) {
            const normalizedGender = String(raw.gender).toLowerCase().trim();

            if (!["male", "female"].includes(normalizedGender)) {
                return res.status(400).json({
                    success: false,
                    message: "Gender must be male or female",
                });
            }

            update.gender = normalizedGender;
        }

        if (raw.dateOfBirth !== undefined) {
            if (raw.dateOfBirth === null || raw.dateOfBirth === "") {
                update.dateOfBirth = null;
            } else {
                const dob = parseDateOfBirth(raw.dateOfBirth);
                if (!dob) {
                    return res.status(400).json({
                        success: false,
                        message: "dateOfBirth must be D-M-Y (e.g. 15-05-1995)",
                    });
                }
                update.dateOfBirth = dob;
            }
        }

        if (raw.countryCode !== undefined || raw.ownerCountryCode !== undefined) {
            update.countryCode = String(body.ownerCountryCode || "").trim();
        }

        if (
            raw.ownerContactNumber !== undefined ||
            raw.ownerPhoneNumber !== undefined ||
            raw.contactNumber !== undefined
        ) {
            update.contactNumber = String(body.ownerContactNumber || "").trim();
        }

        if (
            raw.headOfficeContactNumber !== undefined ||
            raw.restaurantContactNumber !== undefined ||
            raw.businessContactNumber !== undefined ||
            raw.secondaryContactNumber !== undefined
        ) {
            const value = String(body.headOfficeContactNumber || "").trim();
            update.restaurantContactNumber = value;
            update.secondaryContactNumber = value;
        }

        if (
            raw.headOfficeMail !== undefined ||
            raw.restaurantBusinessEmail !== undefined ||
            raw.businessEmail !== undefined
        ) {
            const email = body.headOfficeMail
                ? String(body.headOfficeMail).toLowerCase().trim()
                : "";
            if (email && !isValidEmail(email)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid headOfficeMail",
                });
            }
            update.restaurantBusinessEmail = email;
        }

        if (
            raw.businessRegistrationNumber !== undefined ||
            raw.registrationNumber !== undefined
        ) {
            update.businessRegistrationNumber = String(
                body.businessRegistrationNumber || ""
            ).trim();
        }

        if (raw.ntnNumber !== undefined || raw.ntn !== undefined) {
            update.ntnNumber = String(body.ntnNumber || "").trim();
        }

        if (
            raw.headOfficeAddress !== undefined ||
            raw.completeAddress !== undefined ||
            raw.headAddress !== undefined ||
            raw.address !== undefined
        ) {
            update.headAddress = String(body.headOfficeAddress || "").trim();
        }

        if (raw.country !== undefined) {
            update.country = String(raw.country).trim();
        }

        if (raw.province !== undefined) {
            update.province = String(raw.province).trim();
        }

        if (
            raw.headOfficeCityName !== undefined ||
            raw.city !== undefined
        ) {
            update.city = String(body.headOfficeCityName || "").trim();
        }

        if (
            raw.headOfficeDistrict !== undefined ||
            raw.district !== undefined
        ) {
            update.district = String(body.headOfficeDistrict || "").trim();
        }

        if (raw.postalCode !== undefined) {
            update.postalCode = String(raw.postalCode || "").trim();
        }

        if (raw.businessType !== undefined) {
            update.businessType = String(raw.businessType).trim();
        }

        if (raw.currency !== undefined) {
            const normalizedCurrency = normalizeCurrencyCode(raw.currency);

            if (!normalizedCurrency) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid currency. Allowed: ${CURRENCY_CODES.join(", ")}`,
                });
            }

            update.currency = normalizedCurrency;
        }

        if (raw.accountStatus !== undefined || raw.isActive !== undefined) {
            update.isActive = parseAccountStatus(
                body.accountStatus,
                merchant.isActive !== false
            );
        }

        if (
            raw.longitude !== undefined ||
            raw.long !== undefined ||
            raw.lng !== undefined
        ) {
            if (
                body.longitude === null ||
                body.longitude === undefined ||
                body.longitude === ""
            ) {
                update.longitude = null;
            } else {
                const longitude = Number(body.longitude);
                if (!Number.isFinite(longitude)) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid longitude",
                    });
                }
                update.longitude = longitude;
            }
        }

        if (
            raw.latitude !== undefined ||
            raw.lat !== undefined
        ) {
            if (
                body.latitude === null ||
                body.latitude === undefined ||
                body.latitude === ""
            ) {
                update.latitude = null;
            } else {
                const latitude = Number(body.latitude);
                if (!Number.isFinite(latitude)) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid latitude",
                    });
                }
                update.latitude = latitude;
            }
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No merchant fields provided to update",
            });
        }

        const updatedMerchant = await Merchant.findByIdAndUpdate(
            merchant._id,
            update,
            { new: true, runValidators: true }
        );

        return res.status(200).json({
            success: true,
            message: "Merchant updated successfully",
            bussiness: {
                id: parentBussiness._id,
                name: parentBussiness.name,
                slug: parentBussiness.slug || "",
            },
            merchant: formatMerchant(updatedMerchant),
            sidebar: await getSidebarForUser(req.user),
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "Merchant with this name, email, CNIC, or domain already exists",
            });
        }

        console.error("Update merchant error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update merchant",
        });
    }
};

export default updateMerchant;
