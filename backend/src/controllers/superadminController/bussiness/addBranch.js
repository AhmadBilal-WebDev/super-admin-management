import Branch from "../../../models/superadminModels/bussiness/branch.js";
import formatBranch from "../../../utils/superadminUtils/formatBranch.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import findMerchant from "../../../utils/superadminUtils/findMerchant.js";
import hasSidebarButton from "../../../utils/superadminUtils/hasSidebarButton.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import normalizeBranchCoordinates from "../../../utils/superadminUtils/normalizeBranchCoordinates.js";
import {
    isValidEmail,
    resolveBranchBody,
} from "../../../utils/superadminUtils/branchPayload.js";
import { getSidebarForUser } from "../../../constants/superadminConstants/sidebarCatalog.js";
import { grantSidebarPath } from "../../../utils/superadminUtils/grantSidebarPath.js";

const addBranch = async (req, res) => {
    try {
        if (!hasSidebarButton(req.user, "merchantdirectory", "createbussiness")) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to add a branch",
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

        if (merchant.isActive === false) {
            return res.status(400).json({
                success: false,
                message: "This merchant is inactive",
            });
        }

        const body = resolveBranchBody(req.body);

        const requiredFields = {
            branchCityName: body.branchCityName,
            branchCode: body.branchCode,
            address: body.address,
            country: body.country,
            province: body.province,
            city: body.city,
            district: body.district,
            countryCode: body.countryCode,
            branchContactNumber: body.branchContactNumber,
            branchUsedOtpEmail: body.branchUsedOtpEmail,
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

        const coords = normalizeBranchCoordinates(
            { latitude: body.latitude, longitude: body.longitude },
            { required: true }
        );

        if (coords.error) {
            return res.status(400).json({
                success: false,
                message: coords.error,
            });
        }

        const trimmedName = String(body.branchCityName).trim();
        const normalizedBranchCode = String(body.branchCode).trim().toUpperCase();
        const nameKey = trimmedName.toLowerCase();
        const slug = toBussinessSlug(trimmedName);

        if (!slug) {
            return res.status(400).json({
                success: false,
                message: "branchCityName must contain letters or numbers",
            });
        }

        const normalizedEmail = body.branchEmail
            ? String(body.branchEmail).toLowerCase().trim()
            : "";
        const normalizedOtpEmail = String(body.branchUsedOtpEmail || "")
            .toLowerCase()
            .trim();

        if (normalizedEmail && !isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Invalid branchEmail",
            });
        }

        if (!normalizedOtpEmail || !isValidEmail(normalizedOtpEmail)) {
            return res.status(400).json({
                success: false,
                message: "Valid branchUsedOtpEmail is required",
            });
        }

        const existingBranch = await Branch.findOne({
            merchantId: merchant._id,
            $or: [
                { nameKey },
                { slug },
                { branchCode: normalizedBranchCode },
            ],
        });

        if (existingBranch) {
            return res.status(409).json({
                success: false,
                message:
                    "Branch name or branch code already exists for this merchant",
            });
        }

        const branch = await Branch.create({
            bussinessId: parentBussiness._id,
            merchantId: merchant._id,
            name: trimmedName,
            nameKey,
            slug,
            branchCode: normalizedBranchCode,
            address: String(body.address).trim(),
            country: String(body.country).trim(),
            province: String(body.province).trim(),
            city: String(body.city).trim(),
            district: String(body.district).trim(),
            postalCode: body.postalCode ? String(body.postalCode).trim() : "",
            countryCode: String(body.countryCode).trim(),
            contactNumber: String(body.branchContactNumber).trim(),
            email: normalizedEmail,
            otpEmail: normalizedOtpEmail,
            managerName: body.managerName ? String(body.managerName).trim() : "",
            managerContact: body.managerContact
                ? String(body.managerContact).trim()
                : "",
            openingTime: body.openingTime
                ? String(body.openingTime).trim()
                : "",
            closingTime: body.closingTime
                ? String(body.closingTime).trim()
                : "",
            latitude: coords.latitude,
            longitude: coords.longitude,
            isActive:
                body.isActive === undefined
                    ? true
                    : body.isActive === true || body.isActive === "true",
            createdBy: req.user._id,
        });

        await grantSidebarPath(req.user, [
            "viewbussiness",
            parentBussiness._id,
            merchant._id,
            branch._id,
        ]);

        return res.status(201).json({
            success: true,
            message: "Branch added successfully",
            bussiness: {
                id: parentBussiness._id,
                name: parentBussiness.name,
                slug: parentBussiness.slug || "",
            },
            merchant: {
                id: merchant._id,
                name: merchant.name,
                restaurantName: merchant.name,
                slug: merchant.slug || "",
            },
            branch: formatBranch(branch),
            // sidebar: await getSidebarForUser(req.user),
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "Branch name or branch code already exists for this merchant",
            });
        }

        console.error("Add branch error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to add branch",
        });
    }
};

export default addBranch;
