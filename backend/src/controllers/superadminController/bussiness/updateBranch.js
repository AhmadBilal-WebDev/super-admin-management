import Branch from "../../../models/superadminModels/bussiness/branch.js";
import formatBranch from "../../../utils/superadminUtils/formatBranch.js";
import findBussiness from "../../../utils/superadminUtils/findBussiness.js";
import findMerchant from "../../../utils/superadminUtils/findMerchant.js";
import findBranch from "../../../utils/superadminUtils/findBranch.js";
import hasSidebarButton from "../../../utils/superadminUtils/hasSidebarButton.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import normalizeBranchCoordinates from "../../../utils/superadminUtils/normalizeBranchCoordinates.js";
import {
    isValidEmail,
    resolveBranchBody,
} from "../../../utils/superadminUtils/branchPayload.js";
import { getSidebarForUser } from "../../../constants/superadminConstants/sidebarCatalog.js";

const updateBranch = async (req, res) => {
    try {
        if (!hasSidebarButton(req.user, "merchantdirectory", "createbussiness")) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to update a branch",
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

        const branch = await findBranch(
            req.params.branchId,
            merchant._id,
            parentBussiness._id
        );

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Branch not found for this merchant",
            });
        }

        const raw = req.body || {};
        const body = resolveBranchBody(raw);
        const update = {};

        const nameProvided =
            raw.branchCityName !== undefined || raw.name !== undefined;

        if (nameProvided) {
            const trimmedName = String(body.branchCityName || "").trim();

            if (!trimmedName) {
                return res.status(400).json({
                    success: false,
                    message: "branchCityName is required",
                });
            }

            const nameKey = trimmedName.toLowerCase();
            const slug = toBussinessSlug(trimmedName);

            if (!slug) {
                return res.status(400).json({
                    success: false,
                    message: "branchCityName must contain letters or numbers",
                });
            }

            const existingName = await Branch.findOne({
                merchantId: merchant._id,
                _id: { $ne: branch._id },
                $or: [{ nameKey }, { slug }],
            });

            if (existingName) {
                return res.status(409).json({
                    success: false,
                    message: "Branch name already exists for this merchant",
                });
            }

            update.name = trimmedName;
            update.nameKey = nameKey;
            update.slug = slug;
        }

        if (raw.branchCode !== undefined) {
            const normalizedBranchCode = String(body.branchCode || "")
                .trim()
                .toUpperCase();

            if (!normalizedBranchCode) {
                return res.status(400).json({
                    success: false,
                    message: "branchCode is required",
                });
            }

            const existingCode = await Branch.findOne({
                merchantId: merchant._id,
                _id: { $ne: branch._id },
                branchCode: normalizedBranchCode,
            });

            if (existingCode) {
                return res.status(409).json({
                    success: false,
                    message: "Branch code already exists for this merchant",
                });
            }

            update.branchCode = normalizedBranchCode;
        }

        if (raw.address !== undefined) {
            const trimmed = String(raw.address).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "address is required",
                });
            }
            update.address = trimmed;
        }

        if (raw.country !== undefined) {
            const trimmed = String(raw.country).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "country is required",
                });
            }
            update.country = trimmed;
        }

        if (raw.province !== undefined) {
            const trimmed = String(raw.province).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "province is required",
                });
            }
            update.province = trimmed;
        }

        if (raw.city !== undefined) {
            const trimmed = String(raw.city).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "city is required",
                });
            }
            update.city = trimmed;
        }

        if (raw.district !== undefined) {
            const trimmed = String(raw.district).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "district is required",
                });
            }
            update.district = trimmed;
        }

        if (raw.postalCode !== undefined) {
            update.postalCode = String(raw.postalCode || "").trim();
        }

        if (raw.countryCode !== undefined) {
            const trimmed = String(raw.countryCode).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "countryCode is required",
                });
            }
            update.countryCode = trimmed;
        }

        if (
            raw.branchContactNumber !== undefined ||
            raw.contactNumber !== undefined
        ) {
            const trimmed = String(body.branchContactNumber || "").trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "branchContactNumber is required",
                });
            }
            update.contactNumber = trimmed;
        }

        if (raw.branchEmail !== undefined || raw.email !== undefined) {
            const normalizedEmail = body.branchEmail
                ? String(body.branchEmail).toLowerCase().trim()
                : "";

            if (normalizedEmail && !isValidEmail(normalizedEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branchEmail",
                });
            }

            update.email = normalizedEmail;
        }

        if (
            raw.branchUsedOtpEmail !== undefined ||
            raw.otpEmail !== undefined
        ) {
            const normalizedOtpEmail = String(body.branchUsedOtpEmail || "")
                .toLowerCase()
                .trim();

            if (!normalizedOtpEmail || !isValidEmail(normalizedOtpEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Valid branchUsedOtpEmail is required",
                });
            }

            update.otpEmail = normalizedOtpEmail;
        }

        if (raw.managerName !== undefined) {
            update.managerName = String(raw.managerName || "").trim();
        }

        if (raw.managerContact !== undefined) {
            update.managerContact = String(raw.managerContact || "").trim();
        }

        if (raw.openingTime !== undefined) {
            update.openingTime = String(raw.openingTime || "").trim();
        }

        if (raw.closingTime !== undefined) {
            update.closingTime = String(raw.closingTime || "").trim();
        }

        if (raw.latitude !== undefined || raw.longitude !== undefined) {
            const coords = normalizeBranchCoordinates(
                {
                    latitude:
                        raw.latitude !== undefined
                            ? raw.latitude
                            : branch.latitude,
                    longitude:
                        raw.longitude !== undefined
                            ? raw.longitude
                            : branch.longitude,
                },
                { required: true }
            );

            if (coords.error) {
                return res.status(400).json({
                    success: false,
                    message: coords.error,
                });
            }

            update.latitude = coords.latitude;
            update.longitude = coords.longitude;
        }

        if (raw.isActive !== undefined) {
            const nextActive =
                raw.isActive === true || raw.isActive === "true";

            if (nextActive && merchant.isActive === false) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Cannot activate branch while merchant is inactive. Activate the merchant first",
                });
            }

            update.isActive = nextActive;
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No branch fields provided to update",
            });
        }

        const updatedBranch = await Branch.findByIdAndUpdate(branch._id, update, {
            new: true,
            runValidators: true,
        });

        return res.status(200).json({
            success: true,
            message: "Branch updated successfully",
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
            branch: formatBranch(updatedBranch),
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

        console.error("Update branch error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update branch",
        });
    }
};

export default updateBranch;
