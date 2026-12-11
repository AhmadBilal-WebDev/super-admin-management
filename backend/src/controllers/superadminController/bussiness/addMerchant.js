import Merchant from "../../../models/superadminModels/bussiness/merchant.js";
import formatMerchant from "../../../utils/superadminUtils/formatMerchant.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import hasSidebarButton from "../../../utils/superadminUtils/hasSidebarButton.js";
import { getSidebarForUser } from "../../../constants/superadminConstants/sidebarCatalog.js";
import { grantSidebarPath } from "../../../utils/superadminUtils/grantSidebarPath.js";
import bcrypt from "bcryptjs";
import sendOtpEmail from "../../../utils/superadminUtils/sendOtpEmail.js";
import {
    MERCHANT_OTP_EXPIRY_MS,
    MERCHANT_OTP_VALIDITY_TEXT,
} from "../../../constants/superadminConstants/otpExpiry.js";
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
const addMerchant = async (req, res) => {
    try {
        if (!hasSidebarButton(req.user, "merchantdirectory", "createbussiness")) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to add a merchant",
            });
        }

        const parentBussiness = await findBussiness(req.params.bussinessId);

        if (!parentBussiness) {
            return res.status(404).json({
                success: false,
                message: "Business category not found",
            });
        }

        if (parentBussiness.isActive === false) {
            return res.status(400).json({
                success: false,
                message: "This business category is inactive",
            });
        }

        let requestBody;
        try {
            requestBody = parseMerchantRequestBody(req.body);
        } catch (parseError) {
            return res.status(parseError.status || 400).json({
                success: false,
                message: parseError.message || "Invalid request body",
            });
        }

        const body = resolveMerchantBody(requestBody);

        const requiredFields = {
            restaurantName: body.restaurantName,
            ownerFirstName: body.ownerFirstName,
            ownerLastName: body.ownerLastName,
            ownerEmail: body.ownerEmail,
            ownerCnic: body.ownerCnic,
            frontendDomainUrl: body.frontendDomainUrl,
            gender: body.gender,
            countryCode: body.ownerCountryCode,
            ownerContactNumber: body.ownerContactNumber,
            headOfficeAddress: body.headOfficeAddress,
            country: body.country,
            province: body.province,
            headOfficeCityName: body.headOfficeCityName,
            headOfficeDistrict: body.headOfficeDistrict,
            businessType: body.businessType,
            currency: body.currency,
        };

        const missingField = Object.entries(requiredFields).find(
            ([, value]) => !value || !String(value).trim()
        );

        if (missingField) {
            return res.status(400).json({
                success: false,
                message: `${missingField[0]} is required`,
            });
        }

        const trimmedName = String(body.restaurantName).trim();
        const normalizedEmail = String(body.ownerEmail).toLowerCase().trim();
        const normalizedCnic = normalizeCnic(body.ownerCnic);
        const normalizedGender = String(body.gender).toLowerCase().trim();
        const normalizedDomainUrl = normalizeDomainUrl(body.frontendDomainUrl);
        const dob = parseDateOfBirth(body.dateOfBirth);

        if (body.dateOfBirth && !dob) {
            return res.status(400).json({
                success: false,
                message: "dateOfBirth must be D-M-Y (e.g. 15-05-1995)",
            });
        }

        if (!["male", "female"].includes(normalizedGender)) {
            return res.status(400).json({
                success: false,
                message: "Gender must be male or female",
            });
        }

        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Invalid owner email",
            });
        }

        if (!isValidCnic(normalizedCnic)) {
            return res.status(400).json({
                success: false,
                message:
                    "Owner CNIC must be a valid 13-digit number (dashes allowed)",
            });
        }

        if (!isValidUrl(normalizedDomainUrl)) {
            return res.status(400).json({
                success: false,
                message: "Invalid frontend domain URL",
            });
        }

        const restaurantBusinessEmail = body.headOfficeMail
            ? String(body.headOfficeMail).toLowerCase().trim()
            : "";

        if (restaurantBusinessEmail && !isValidEmail(restaurantBusinessEmail)) {
            return res.status(400).json({
                success: false,
                message: "Invalid headOfficeMail",
            });
        }

        const normalizedCurrency = normalizeCurrencyCode(body.currency);

        if (!normalizedCurrency) {
            return res.status(400).json({
                success: false,
                message: `Invalid currency. Allowed: ${CURRENCY_CODES.join(", ")}`,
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
            $or: [{ nameKey }, { slug }],
        });

        if (existingInCategory) {
            return res.status(409).json({
                success: false,
                message:
                    "Restaurant name already exists in this business category",
            });
        }

        const existingEmail = await Merchant.findOne({
            ownerEmail: normalizedEmail,
        });
        if (existingEmail) {
            return res.status(409).json({
                success: false,
                message: "Owner email is already registered for another merchant",
            });
        }

        const existingCnic = await Merchant.findOne({
            ownerCnic: normalizedCnic,
        });
        if (existingCnic) {
            return res.status(409).json({
                success: false,
                message: "Owner CNIC is already registered for another merchant",
            });
        }

        const existingDomain = await Merchant.findOne({
            frontendDomainUrl: normalizedDomainUrl,
        });
        if (existingDomain) {
            return res.status(409).json({
                success: false,
                message: "Frontend domain URL is already in use",
            });
        }

        const longitude =
            body.longitude === undefined || body.longitude === null || body.longitude === ""
                ? null
                : Number(body.longitude);
        const latitude =
            body.latitude === undefined || body.latitude === null || body.latitude === ""
                ? null
                : Number(body.latitude);

        if (longitude !== null && !Number.isFinite(longitude)) {
            return res.status(400).json({
                success: false,
                message: "Invalid longitude",
            });
        }

        if (latitude !== null && !Number.isFinite(latitude)) {
            return res.status(400).json({
                success: false,
                message: "Invalid latitude",
            });
        }

        const otp = String(Math.floor(100000 + Math.random() * 900000));
        const hashedOtp = await bcrypt.hash(otp, 10);
        const otpExpiresAt = new Date(Date.now() + MERCHANT_OTP_EXPIRY_MS);
        const isActive = parseAccountStatus(body.accountStatus, true);

        const merchant = await Merchant.create({
            bussinessId: parentBussiness._id,
            name: trimmedName,
            nameKey,
            slug,
            description: body.description ? String(body.description).trim() : "",
            restaurantLogo: "",
            profilePitcher: "",
            ownerFirstName: String(body.ownerFirstName).trim(),
            ownerLastName: String(body.ownerLastName).trim(),
            ownerEmail: normalizedEmail,
            ownerCnic: normalizedCnic,
            frontendDomainUrl: normalizedDomainUrl,
            gender: normalizedGender,
            dateOfBirth: dob,
            countryCode: String(body.ownerCountryCode).trim(),
            contactNumber: String(body.ownerContactNumber).trim(),
            secondaryContactNumber: body.headOfficeContactNumber
                ? String(body.headOfficeContactNumber).trim()
                : "",
            restaurantBusinessEmail,
            restaurantContactNumber: body.headOfficeContactNumber
                ? String(body.headOfficeContactNumber).trim()
                : "",
            businessRegistrationNumber: body.businessRegistrationNumber
                ? String(body.businessRegistrationNumber).trim()
                : "",
            ntnNumber: body.ntnNumber ? String(body.ntnNumber).trim() : "",
            headAddress: String(body.headOfficeAddress).trim(),
            country: String(body.country).trim(),
            province: String(body.province).trim(),
            city: String(body.headOfficeCityName).trim(),
            district: String(body.headOfficeDistrict).trim(),
            postalCode: body.postalCode ? String(body.postalCode).trim() : "",
            businessType: String(body.businessType).trim(),
            currency: normalizedCurrency,
            longitude,
            latitude,
            isActive,
            otp: hashedOtp,
            otpExpiresAt,
            isOwnerEmailVerified: false,
            createdBy: req.user._id,
        });

        await grantSidebarPath(req.user, [
            "viewbussiness",
            parentBussiness._id,
            merchant._id,
        ]);

        await sendOtpEmail({
            to: merchant.ownerEmail,
            otp,
            name: merchant.ownerFirstName,
            subject: "Super Admin Management - Merchant Owner Verification OTP",
            subtitle: "Merchant Account Verification",
            message: `Your merchant <strong>${merchant.name}</strong> has been created under <strong>${parentBussiness.name}</strong>. Use this 6-digit OTP to verify your owner email. This code is valid for <strong>${MERCHANT_OTP_VALIDITY_TEXT}</strong>.`,
        });

        return res.status(201).json({
            success: true,
            message: "Merchant added successfully. OTP sent to owner email",
            bussiness: {
                id: parentBussiness._id,
                name: parentBussiness.name,
                slug: parentBussiness.slug || "",
            },
            merchant: formatMerchant(merchant),
            otpExpiresAt,
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "Merchant with this name, email, CNIC, or domain already exists",
            });
        }

        console.error("Add merchant error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to add merchant",
        });
    }
};

export default addMerchant;
