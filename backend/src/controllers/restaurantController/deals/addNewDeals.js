import Deal from "../../../models/restaurantModels/deal.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import formatDeal from "../../../utils/restaurantUtils/formatDeal.js";
import {
    assertCatalogPermission,
    parseBoolean,
    parseJsonField,
    resolveCatalogWriteScope,
    getMerchantBranches,
} from "../../../utils/restaurantUtils/catalogScope.js";
import {
    normalizeCatalogTags,
    mergeTagsWithFlags,
    syncFlagsFromTags,
} from "../../../constants/restaurantConstant/catalogTags.js";
import { resolvePricing } from "../../../utils/restaurantUtils/productPricing.js";

const VALID_DAYS = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
];

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

const parseOptionalDate = (value, fieldName) => {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid ${fieldName}`);
    }

    return date;
};

const normalizeImageUrl = (raw) => {
    if (raw === undefined || raw === null || raw === "") return "";
    if (Array.isArray(raw)) {
        return String(raw[0] || "").trim();
    }
    return String(raw).trim();
};

const normalizeVariantItems = (raw, variantName = "variant") => {
    if (raw === undefined || raw === null || raw === "") return [];

    const items = parseJsonField(raw, []);
    if (!Array.isArray(items)) {
        throw new Error(`Items must be an array for "${variantName}"`);
    }

    return items.map((item) => {
        const name = String(item?.name || "").trim();
        if (!name) {
            throw new Error(`Each item in "${variantName}" must have a name`);
        }

        const quantity = Math.max(1, Number(item?.quantity) || 1);
        const price = Number(item?.price);

        if (Number.isNaN(price) || price < 0) {
            throw new Error(`Valid price is required for item "${name}"`);
        }

        return {
            name,
            quantity,
            image: normalizeImageUrl(item?.image || item?.img),
            price: roundMoney(price),
            productId: item?.productId || null,
            _lineTotal: roundMoney(price * quantity),
        };
    });
};

const stripItemHelpers = (item) => ({
    name: item.name,
    quantity: item.quantity,
    image: item.image || "",
    price: item.price,
    productId: item.productId || null,
});

const normalizeVariants = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];

    const variants = parseJsonField(raw, []);
    if (!Array.isArray(variants)) throw new Error("Variants must be an array");

    return variants.map((variant) => {
        const name = String(variant?.name || variant?.size || "").trim();
        if (!name) throw new Error("Each variant must have a name");

        const itemsWithHelpers = normalizeVariantItems(variant?.items, name);
        if (!itemsWithHelpers.length) {
            throw new Error(`Add at least one item inside variant "${name}"`);
        }

        const itemsTotal = roundMoney(
            itemsWithHelpers.reduce((sum, item) => sum + item._lineTotal, 0)
        );

        // If client sends variant.price, it must match items sum
        if (
            variant?.price !== undefined &&
            variant?.price !== null &&
            variant?.price !== ""
        ) {
            const sentPrice = roundMoney(Number(variant.price));
            if (Number.isNaN(sentPrice) || sentPrice !== itemsTotal) {
                throw new Error(
                    `Variant "${name}" price (${variant.price}) must equal items total (${itemsTotal})`
                );
            }
        }

        const variantPricing = resolvePricing({
            price: itemsTotal,
            discount: variant?.discount,
            discountPercent: variant?.discountPercent,
        });

        if (variantPricing.error) {
            throw new Error(`${variantPricing.error} for variant "${name}"`);
        }

        // If client sends finalPrice, it must match price after discount
        if (
            variant?.finalPrice !== undefined &&
            variant?.finalPrice !== null &&
            variant?.finalPrice !== ""
        ) {
            const sentFinal = roundMoney(Number(variant.finalPrice));
            if (
                Number.isNaN(sentFinal) ||
                sentFinal !== variantPricing.finalPrice
            ) {
                throw new Error(
                    `Variant "${name}" finalPrice (${variant.finalPrice}) must equal ${variantPricing.finalPrice} after ${variantPricing.discount}% discount`
                );
            }
        }

        const discountType = String(variant?.discountType || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, "_");
        const allowedDiscountTypes = [
            "promo",
            "seasonal",
            "happy_hour",
            "clearance",
            "launch",
            "loyalty",
            "flash",
            "festival",
            "other",
        ];
        if (variantPricing.discount > 0 && !discountType) {
            throw new Error(
                `discountType is required when discount > 0 for variant "${name}"`
            );
        }
        if (discountType && !allowedDiscountTypes.includes(discountType)) {
            throw new Error(
                `Invalid discountType for variant "${name}". Use: promo, seasonal, happy_hour, clearance, launch, loyalty, flash, festival, other`
            );
        }

        return {
            name,
            size: String(variant?.size || "").trim(),
            portion: String(variant?.portion || "").trim(),
            image: normalizeImageUrl(variant?.image || variant?.img),
            price: variantPricing.price,
            discount: variantPricing.discount,
            discountType,
            sku: variant?.sku ? String(variant.sku).trim().toUpperCase() : "",
            isActive: parseBoolean(variant?.isActive, true),
            items: itemsWithHelpers.map(stripItemHelpers),
            _finalPrice: variantPricing.finalPrice,
        };
    });
};

const VALID_ADDON_UNITS = [
    "pc",
    "pcs",
    "piece",
    "pieces",
    "kg",
    "g",
    "ml",
    "l",
    "liter",
    "litre",
    "portion",
    "pack",
    "cup",
    "slice",
];

const normalizeAddonUnit = (raw) => {
    const unit = String(raw || "pc")
        .trim()
        .toLowerCase();
    if (!unit) return "pc";
    if (!VALID_ADDON_UNITS.includes(unit)) {
        throw new Error(
            `Invalid addon unit "${raw}". Use: pc, kg, g, ml, l, portion, pack, cup, slice`
        );
    }
    if (unit === "pcs" || unit === "piece" || unit === "pieces") return "pc";
    if (unit === "liter" || unit === "litre") return "l";
    return unit;
};

const normalizeAddons = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];

    const addons = parseJsonField(raw, []);
    if (!Array.isArray(addons)) throw new Error("Add-ons must be an array");

    return addons.map((addon) => {
        const name = String(addon?.name || "").trim();
        const price = Number(addon?.price ?? 0);

        if (!name) throw new Error("Each add-on must have a name");
        if (Number.isNaN(price) || price < 0) {
            throw new Error(`Invalid price for add-on "${name}"`);
        }

        const unitQuantity = Number(
            addon?.unitQuantity ?? addon?.quantity ?? 1
        );
        if (Number.isNaN(unitQuantity) || unitQuantity < 0) {
            throw new Error(`Invalid unitQuantity for add-on "${name}"`);
        }

        return {
            name,
            price,
            image: normalizeImageUrl(addon?.image || addon?.img),
            unit: normalizeAddonUnit(addon?.unit),
            unitQuantity: unitQuantity || 1,
            isActive: parseBoolean(addon?.isActive, true),
            isRequired: parseBoolean(addon?.isRequired, false),
            maxQuantity: Math.max(1, Number(addon?.maxQuantity) || 1),
        };
    });
};

const syncDealPriceFromVariants = (variants = []) => {
    const active = variants.filter((v) => v.isActive !== false);
    const list = active.length ? active : variants;

    if (!list.length) {
        return {
            originalPrice: 0,
            discountPercent: 0,
            dealPrice: 0,
        };
    }

    let cheapest = list[0];
    for (const variant of list) {
        const finalPrice =
            variant._finalPrice !== undefined
                ? variant._finalPrice
                : resolvePricing({
                      price: variant.price,
                      discount: variant.discount,
                  }).finalPrice;

        const cheapestFinal =
            cheapest._finalPrice !== undefined
                ? cheapest._finalPrice
                : resolvePricing({
                      price: cheapest.price,
                      discount: cheapest.discount,
                  }).finalPrice;

        if (finalPrice < cheapestFinal) {
            cheapest = variant;
        }
    }

    return {
        originalPrice: cheapest.price ?? 0,
        discountPercent: cheapest.discount ?? 0,
        dealPrice:
            cheapest._finalPrice !== undefined
                ? cheapest._finalPrice
                : resolvePricing({
                      price: cheapest.price,
                      discount: cheapest.discount,
                  }).finalPrice,
    };
};

const stripVariantHelpers = (variants = []) =>
    variants.map(({ _finalPrice, ...variant }) => variant);

const normalizeDays = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];
    const parsed = parseJsonField(raw, raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list
        .map((day) => String(day).trim().toLowerCase())
        .filter((day) => VALID_DAYS.includes(day));
};

const normalizeAllergens = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];
    const parsed = parseJsonField(raw, raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.map((item) => String(item).trim()).filter(Boolean);
};

const assertSkuAvailable = async ({
    merchantId,
    sku,
    showAllBranches,
    branchId,
}) => {
    const sameSkuDeals = await Deal.find({ merchantId, sku }).sort({
        createdAt: 1,
    });

    const alreadyAllBranchSku = sameSkuDeals.find(
        (item) => item.showAllBranches === true
    );

    if (alreadyAllBranchSku) {
        return {
            error: {
                status: 409,
                message:
                    "SKU already exists on all branches. Change SKU or update that deal",
                dealId: alreadyAllBranchSku._id,
            },
        };
    }

    if (showAllBranches === true) {
        if (sameSkuDeals.length > 0) {
            return {
                error: {
                    status: 409,
                    message:
                        "SKU already exists on another branch. Change SKU before adding to all branches",
                },
            };
        }
        return { ok: true };
    }

    const sameBranchSku = sameSkuDeals.find(
        (item) =>
            item.showAllBranches !== true &&
            String(item.branchId || "") === String(branchId || "")
    );

    if (sameBranchSku) {
        return {
            error: {
                status: 409,
                message:
                    "SKU already exists for this branch. Change SKU to create a new deal",
                dealId: sameBranchSku._id,
            },
        };
    }

    return { ok: true };
};

const addNewDeals = async (req, res) => {
    try {
        const scope = await resolveCatalogWriteScope(req);

        if (scope.error) {
            return res.status(scope.error.status).json({
                success: false,
                message: scope.error.message,
            });
        }

        const permissionCheck = assertCatalogPermission(
            scope.account,
            "catalog",
            "dealscombos"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        const {
            name,
            sku,
            shortDescription,
            description,
            termsAndConditions,
            displayOrder,
            sort,
            isActive,
            status,
            startDate,
            endDate,
            slug,
            availabilityStatus,
            availableFrom,
            availableTo,
            stockQuantity,
            maxPerOrder,
            calories,
            preparationTime,
            notes,
        } = req.body;

        if (!name || !String(name).trim()) {
            return res.status(400).json({
                success: false,
                message: "Deal name is required",
            });
        }

        if (!sku || !String(sku).trim()) {
            return res.status(400).json({
                success: false,
                message: "SKU is required",
            });
        }

        const trimmedName = String(name).trim();
        const normalizedSlug = toBussinessSlug(slug || trimmedName);
        const normalizedSku = String(sku).trim().toUpperCase();

        if (!normalizedSlug) {
            return res.status(400).json({
                success: false,
                message: "Deal name must contain letters or numbers",
            });
        }

        const existing = await Deal.findOne({
            merchantId: scope.owner._id,
            slug: normalizedSlug,
            showAllBranches: scope.showAllBranches,
            branchId: scope.branchId,
        });

        if (existing) {
            return res.status(409).json({
                success: false,
                message: scope.showAllBranches
                    ? "Deal already exists for all branches"
                    : "Deal already exists in this branch",
            });
        }

        const skuCheck = await assertSkuAvailable({
            merchantId: scope.owner._id,
            sku: normalizedSku,
            showAllBranches: scope.showAllBranches,
            branchId: scope.branchId,
        });

        if (skuCheck.error) {
            return res.status(skuCheck.error.status).json({
                success: false,
                message: skuCheck.error.message,
                dealId: skuCheck.error.dealId,
            });
        }

        const statusValue = String(availabilityStatus || "available")
            .trim()
            .toLowerCase();

        if (!["available", "out_of_stock", "unavailable"].includes(statusValue)) {
            return res.status(400).json({
                success: false,
                message:
                    "Availability status must be available, out_of_stock or unavailable",
            });
        }

        let parsedStart = null;
        let parsedEnd = null;
        let tags = [];
        let variants = [];
        let addons = [];
        let availableDays = [];
        let allergens = [];

        try {
            parsedStart = parseOptionalDate(startDate, "start date");
            parsedEnd = parseOptionalDate(endDate, "end date");
            variants = normalizeVariants(req.body.variants);
            addons = normalizeAddons(req.body.addons);
            availableDays = normalizeDays(req.body.availableDays);
            allergens = normalizeAllergens(req.body.allergens);

            if (req.body.tags !== undefined) {
                tags = normalizeCatalogTags(req.body.tags);
            }
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                message: parseError.message,
            });
        }

        if (!variants.length) {
            return res.status(400).json({
                success: false,
                message: "Add at least one variant with items",
            });
        }

        if (parsedStart && parsedEnd && parsedEnd < parsedStart) {
            return res.status(400).json({
                success: false,
                message: "End date must be after start date",
            });
        }

        const dealPricing = syncDealPriceFromVariants(variants);
        const storedVariants = stripVariantHelpers(variants);

        tags = mergeTagsWithFlags({
            tags,
            isFeatured: parseBoolean(req.body.isFeatured, false),
            isRecommended: parseBoolean(req.body.isRecommended, false),
            availabilityStatus: statusValue,
        });
        const synced = syncFlagsFromTags(tags);

        const activeFromStatus =
            status !== undefined
                ? !["inactive", "false", "0", "off"].includes(
                      String(status).trim().toLowerCase()
                  )
                : true;

        const sortValue =
            sort !== undefined && sort !== ""
                ? Number(sort)
                : displayOrder !== undefined && displayOrder !== ""
                  ? Number(displayOrder)
                  : 0;

        const deal = await Deal.create({
            merchantId: scope.owner._id,
            bussinessId: scope.owner.bussinessId,
            branchId: scope.branchId,
            branchName: scope.branchName,
            showAllBranches: scope.showAllBranches,
            name: trimmedName,
            slug: normalizedSlug,
            sku: normalizedSku,
            shortDescription: shortDescription
                ? String(shortDescription).trim()
                : "",
            description: description ? String(description).trim() : "",
            image: normalizeImageUrl(req.body.image || req.body.img),
            originalPrice: dealPricing.originalPrice,
            discountPercent: dealPricing.discountPercent,
            dealPrice: dealPricing.dealPrice,
            tags,
            variants: storedVariants,
            addons,
            termsAndConditions: termsAndConditions
                ? String(termsAndConditions).trim()
                : "",
            availabilityStatus: synced.availabilityStatus || statusValue,
            availableDays,
            availableFrom: availableFrom ? String(availableFrom).trim() : "",
            availableTo: availableTo ? String(availableTo).trim() : "",
            stockQuantity: Math.max(0, Number(stockQuantity) || 0),
            maxPerOrder: Math.max(1, Number(maxPerOrder) || 1),
            calories:
                calories === undefined || calories === null || calories === ""
                    ? null
                    : Number(calories),
            allergens,
            preparationTime:
                preparationTime === undefined ||
                preparationTime === null ||
                preparationTime === ""
                    ? null
                    : Number(preparationTime),
            notes: notes ? String(notes).trim() : "",
            isFeatured: synced.isFeatured,
            isRecommended: synced.isRecommended,
            displayOrder: Number.isNaN(sortValue) ? 0 : sortValue,
            isActive: parseBoolean(isActive, activeFromStatus),
            startDate: parsedStart,
            endDate: parsedEnd,
            createdBy: scope.actorId,
            createdByType: scope.accountType,
        });

        const merchantBranches = await getMerchantBranches(scope.owner._id);
        const liveAllBranches = { branches: merchantBranches };

        return res.status(201).json({
            success: true,
            message: "Deal created successfully",
            frontendDomainUrl: scope.owner.frontendDomainUrl,
            showAllBranches: scope.showAllBranches,
            deal: formatDeal(deal, liveAllBranches),
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Deal already exists for this branch scope",
            });
        }

        console.error("Create deal error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to create deal",
        });
    }
};

export default addNewDeals;
export {
    parseOptionalDate,
    normalizeVariants,
    normalizeAddons,
    normalizeDays,
    normalizeAllergens,
    syncDealPriceFromVariants,
    stripVariantHelpers,
};
