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

const VALID_DISCOUNT_TYPES = [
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

const normalizeDiscountType = (
    raw,
    { requiredWhenDiscount = false, discount = 0 } = {}
) => {
    const value = String(raw || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");

    if (!value) {
        if (requiredWhenDiscount && Number(discount) > 0) {
            throw new Error(
                "discountType is required when discount is greater than 0 (promo, seasonal, happy_hour, clearance, launch, loyalty, flash, festival, other)"
            );
        }
        return "";
    }

    if (!VALID_DISCOUNT_TYPES.includes(value)) {
        throw new Error(
            `Invalid discountType "${raw}". Use: promo, seasonal, happy_hour, clearance, launch, loyalty, flash, festival, other`
        );
    }

    return value;
};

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

/**
 * Display-only items (included in deal).
 * Shows name, qty + unit, description, maxQuantity for the customer.
 */
const normalizeDealItems = (raw, context = "deal") => {
    if (raw === undefined || raw === null || raw === "") return [];

    const items = parseJsonField(raw, []);
    if (!Array.isArray(items)) {
        throw new Error(`Items must be an array for "${context}"`);
    }

    return items.map((item) => {
        const name = String(item?.name || "").trim();
        if (!name) {
            throw new Error(`Each item in "${context}" must have a name`);
        }

        const quantity = Number(item?.quantity ?? 1);
        if (Number.isNaN(quantity) || quantity < 0) {
            throw new Error(`Invalid quantity for item "${name}"`);
        }

        let unit = "pc";
        try {
            unit = normalizeAddonUnit(item?.unit);
        } catch (error) {
            throw new Error(`${error.message} for item "${name}"`);
        }

        const maxQuantity = Math.max(
            1,
            Number(item?.maxQuantity ?? quantity) || 1
        );

        return {
            name,
            description: item?.description
                ? String(item.description).trim()
                : "",
            quantity: quantity || 1,
            unit,
            maxQuantity,
            image: normalizeImageUrl(item?.image || item?.img),
            productId: item?.productId || null,
        };
    });
};

const normalizeVariants = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];

    const variants = parseJsonField(raw, []);
    if (!Array.isArray(variants)) throw new Error("Variants must be an array");

    return variants.map((variant) => {
        const name = String(variant?.name || variant?.size || "").trim();
        if (!name) throw new Error("Each variant must have a name");

        const pricing = resolvePricing({
            price: variant?.price,
            discount: variant?.discount,
            discountPercent: variant?.discountPercent,
            discountPrice: variant?.discountPrice,
        });

        if (pricing.error) {
            throw new Error(`${pricing.error} for variant "${name}"`);
        }

        let discountType = "";
        try {
            discountType = normalizeDiscountType(variant?.discountType, {
                requiredWhenDiscount: true,
                discount: pricing.discount,
            });
        } catch (error) {
            throw new Error(`${error.message} for variant "${name}"`);
        }

        const items = normalizeDealItems(variant?.items, name);

        return {
            name,
            size: String(variant?.size || "").trim(),
            portion: String(variant?.portion || "").trim(),
            image: normalizeImageUrl(variant?.image || variant?.img),
            price: pricing.price,
            discount: pricing.discount,
            discountType,
            sku: variant?.sku ? String(variant.sku).trim().toUpperCase() : "",
            isActive: parseBoolean(variant?.isActive, true),
            items,
            _finalPrice: pricing.finalPrice,
        };
    });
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

const normalizeExtras = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];

    const extras = parseJsonField(raw, []);
    if (!Array.isArray(extras)) throw new Error("Extras must be an array");

    return extras.map((extra) => {
        const name = String(extra?.name || "").trim();
        const price = Number(extra?.price ?? 0);

        if (!name) throw new Error("Each extra must have a name");
        if (Number.isNaN(price) || price < 0) {
            throw new Error(`Invalid price for extra "${name}"`);
        }

        const unitQuantity = Number(
            extra?.unitQuantity ?? extra?.quantity ?? 1
        );
        if (Number.isNaN(unitQuantity) || unitQuantity < 0) {
            throw new Error(`Invalid unitQuantity for extra "${name}"`);
        }

        return {
            name,
            price,
            image: normalizeImageUrl(extra?.image || extra?.img),
            unit: normalizeAddonUnit(extra?.unit),
            unitQuantity: unitQuantity || 1,
            isActive: parseBoolean(extra?.isActive, true),
            isRequired: parseBoolean(extra?.isRequired, false),
            maxQuantity: Math.max(1, Number(extra?.maxQuantity) || 1),
        };
    });
};

const syncDealPriceFromVariants = (variants = []) => {
    const active = variants.filter((v) => v.isActive !== false);
    const list = active.length ? active : variants;

    if (!list.length) {
        return {
            price: 0,
            discount: 0,
            discountType: "",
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

    const finalPrice =
        cheapest._finalPrice !== undefined
            ? cheapest._finalPrice
            : resolvePricing({
                  price: cheapest.price,
                  discount: cheapest.discount,
              }).finalPrice;

    return {
        price: cheapest.price ?? 0,
        discount: cheapest.discount ?? 0,
        discountType: cheapest.discountType || "",
        originalPrice: cheapest.price ?? 0,
        discountPercent: cheapest.discount ?? 0,
        dealPrice: finalPrice,
    };
};

const stripVariantHelpers = (variants = []) =>
    variants.map(({ _finalPrice, ...variant }) => variant);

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
            price,
            discount,
            discountPercent,
            discountPrice,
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
        let extras = [];
        let dealItems = [];
        let availableDays = [];
        let allergens = [];

        try {
            parsedStart = parseOptionalDate(startDate, "start date");
            parsedEnd = parseOptionalDate(endDate, "end date");
            variants = normalizeVariants(req.body.variants);
            addons = normalizeAddons(req.body.addons);
            extras = normalizeExtras(req.body.extras);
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

        if (parsedStart && parsedEnd && parsedEnd < parsedStart) {
            return res.status(400).json({
                success: false,
                message: "End date must be after start date",
            });
        }

        let dealPrice = 0;
        let dealDiscount = 0;
        let dealDiscountType = "";
        let storedVariants = [];
        let storedItems = [];

        if (variants.length) {
            // Variant mode: price/discount/items live on each variant
            const synced = syncDealPriceFromVariants(variants);
            dealPrice = synced.price;
            dealDiscount = synced.discount;
            dealDiscountType = synced.discountType || "";
            storedVariants = stripVariantHelpers(variants);
            storedItems = [];
        } else {
            // Simple mode: top-level price + discount + items
            const pricing = resolvePricing({
                price,
                discount,
                discountPercent,
                discountPrice,
            });

            if (pricing.error) {
                return res.status(400).json({
                    success: false,
                    message: pricing.error,
                });
            }

            try {
                dealDiscountType = normalizeDiscountType(req.body.discountType, {
                    requiredWhenDiscount: true,
                    discount: pricing.discount,
                });
                dealItems = normalizeDealItems(req.body.items, "deal");
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                });
            }

            dealPrice = pricing.price;
            dealDiscount = pricing.discount;
            storedItems = dealItems;
        }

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

        const finalPrice = resolvePricing({
            price: dealPrice,
            discount: dealDiscount,
        }).finalPrice;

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
            price: dealPrice,
            discount: dealDiscount,
            discountType: dealDiscountType,
            originalPrice: dealPrice,
            discountPercent: dealDiscount,
            dealPrice: finalPrice,
            items: storedItems,
            tags,
            variants: storedVariants,
            addons,
            extras,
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
    normalizeDealItems,
    normalizeAddons,
    normalizeExtras,
    normalizeDays,
    normalizeAllergens,
    normalizeDiscountType,
    syncDealPriceFromVariants,
    stripVariantHelpers,
};
