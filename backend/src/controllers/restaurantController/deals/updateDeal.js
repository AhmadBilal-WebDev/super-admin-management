import Deal from "../../../models/restaurantModels/deal.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import formatDeal from "../../../utils/restaurantUtils/formatDeal.js";
import {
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
} from "./addNewDeals.js";
import {
    assertCatalogPermission,
    parseBoolean,
    getCatalogActor,
    resolveCatalogWriteScope,
    getMerchantBranches,
} from "../../../utils/restaurantUtils/catalogScope.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../utils/restaurantUtils/findManageableStaff.js";
import {
    normalizeCatalogTags,
    mergeTagsWithFlags,
    syncFlagsFromTags,
} from "../../../constants/restaurantConstant/catalogTags.js";
import { resolvePricing } from "../../../utils/restaurantUtils/productPricing.js";

const updateDeal = async (req, res) => {
    try {
        const { account, owner } = getCatalogActor(req);

        const domainCheck = assertOwnerDomain(
            owner,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        const permissionCheck = assertCatalogPermission(
            account,
            "catalog",
            "dealscombos"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        const deal = await Deal.findOne({
            _id: req.params.id,
            merchantId: owner._id,
        });

        if (!deal) {
            return res.status(404).json({
                success: false,
                message: "Deal not found",
            });
        }

        const body = req.body;
        const update = {};

        if (body.name !== undefined) {
            const trimmed = String(body.name).trim();
            if (!trimmed) {
                return res.status(400).json({
                    success: false,
                    message: "Deal name is required",
                });
            }
            update.name = trimmed;
            if (body.slug === undefined) {
                update.slug = toBussinessSlug(trimmed);
            }
        }

        if (body.slug !== undefined) {
            const normalizedSlug = toBussinessSlug(body.slug);
            if (!normalizedSlug) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid deal slug",
                });
            }
            update.slug = normalizedSlug;
        }

        if (body.sku !== undefined) {
            const normalizedSku = String(body.sku || "").trim().toUpperCase();
            if (!normalizedSku) {
                return res.status(400).json({
                    success: false,
                    message: "SKU is required",
                });
            }
            update.sku = normalizedSku;
        }

        if (body.shortDescription !== undefined) {
            update.shortDescription = String(body.shortDescription || "").trim();
        }

        if (body.description !== undefined) {
            update.description = String(body.description || "").trim();
        }

        if (body.image !== undefined || body.img !== undefined) {
            const raw = body.image !== undefined ? body.image : body.img;
            update.image = Array.isArray(raw)
                ? String(raw[0] || "").trim()
                : String(raw || "").trim();
        }

        if (body.termsAndConditions !== undefined) {
            update.termsAndConditions = String(
                body.termsAndConditions || ""
            ).trim();
        }

        if (body.sort !== undefined || body.displayOrder !== undefined) {
            const sortValue = Number(
                body.sort !== undefined ? body.sort : body.displayOrder
            );
            update.displayOrder = Number.isNaN(sortValue) ? 0 : sortValue;
        }

        if (body.isActive !== undefined) {
            update.isActive = parseBoolean(body.isActive, deal.isActive);
        }

        if (body.status !== undefined) {
            update.isActive = !["inactive", "false", "0", "off"].includes(
                String(body.status).trim().toLowerCase()
            );
        }

        if (body.availabilityStatus !== undefined) {
            const statusValue = String(body.availabilityStatus)
                .trim()
                .toLowerCase();
            if (
                !["available", "out_of_stock", "unavailable"].includes(
                    statusValue
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Availability status must be available, out_of_stock or unavailable",
                });
            }
            update.availabilityStatus = statusValue;
        }

        if (body.availableFrom !== undefined) {
            update.availableFrom = String(body.availableFrom || "").trim();
        }

        if (body.availableTo !== undefined) {
            update.availableTo = String(body.availableTo || "").trim();
        }

        if (body.stockQuantity !== undefined) {
            update.stockQuantity = Math.max(0, Number(body.stockQuantity) || 0);
        }

        if (body.maxPerOrder !== undefined) {
            update.maxPerOrder = Math.max(1, Number(body.maxPerOrder) || 1);
        }

        if (body.calories !== undefined) {
            update.calories =
                body.calories === null || body.calories === ""
                    ? null
                    : Number(body.calories);
        }

        if (body.preparationTime !== undefined) {
            update.preparationTime =
                body.preparationTime === null || body.preparationTime === ""
                    ? null
                    : Number(body.preparationTime);
        }

        if (body.notes !== undefined) {
            update.notes = String(body.notes || "").trim();
        }

        const existingHasVariants = (deal.variants || []).length > 0;

        try {
            if (body.startDate !== undefined) {
                update.startDate = parseOptionalDate(
                    body.startDate,
                    "start date"
                );
            }
            if (body.endDate !== undefined) {
                update.endDate = parseOptionalDate(body.endDate, "end date");
            }

            if (body.variants !== undefined) {
                const variants = normalizeVariants(body.variants);
                update.variants = stripVariantHelpers(variants);

                if (variants.length) {
                    const dealPricing = syncDealPriceFromVariants(variants);
                    update.price = dealPricing.price;
                    update.discount = dealPricing.discount;
                    update.discountType = dealPricing.discountType || "";
                    update.originalPrice = dealPricing.originalPrice;
                    update.discountPercent = dealPricing.discountPercent;
                    update.dealPrice = dealPricing.dealPrice;
                    update.items = [];
                } else {
                    // Cleared variants → simple mode
                    update.items = normalizeDealItems(
                        body.items !== undefined ? body.items : deal.items,
                        "deal"
                    );

                    if (
                        body.price !== undefined ||
                        body.discount !== undefined ||
                        body.discountPercent !== undefined ||
                        body.discountPrice !== undefined
                    ) {
                        const pricing = resolvePricing({
                            price:
                                body.price !== undefined
                                    ? body.price
                                    : deal.price ?? deal.originalPrice,
                            discount:
                                body.discount !== undefined
                                    ? body.discount
                                    : deal.discount ?? deal.discountPercent,
                            discountPercent: body.discountPercent,
                            discountPrice: body.discountPrice,
                        });
                        if (pricing.error) {
                            return res.status(400).json({
                                success: false,
                                message: pricing.error,
                            });
                        }
                        update.price = pricing.price;
                        update.discount = pricing.discount;
                        update.originalPrice = pricing.price;
                        update.discountPercent = pricing.discount;
                        update.dealPrice = pricing.finalPrice;
                    } else if (
                        update.price === undefined &&
                        (deal.price || deal.originalPrice)
                    ) {
                        const pricing = resolvePricing({
                            price: deal.price ?? deal.originalPrice,
                            discount:
                                deal.discount ?? deal.discountPercent ?? 0,
                        });
                        update.price = pricing.price;
                        update.discount = pricing.discount;
                        update.originalPrice = pricing.price;
                        update.discountPercent = pricing.discount;
                        update.dealPrice = pricing.finalPrice;
                    } else if (
                        body.price === undefined &&
                        !(deal.price || deal.originalPrice)
                    ) {
                        return res.status(400).json({
                            success: false,
                            message:
                                "Simple price is required when variants are empty",
                        });
                    }

                    if (body.discountType !== undefined) {
                        update.discountType = normalizeDiscountType(
                            body.discountType,
                            {
                                requiredWhenDiscount: true,
                                discount:
                                    update.discount !== undefined
                                        ? update.discount
                                        : deal.discount ?? 0,
                            }
                        );
                    }
                }
            } else if (!existingHasVariants) {
                // Simple deal — top-level price / discount / items
                if (
                    body.price !== undefined ||
                    body.discount !== undefined ||
                    body.discountPercent !== undefined ||
                    body.discountPrice !== undefined
                ) {
                    const pricing = resolvePricing({
                        price:
                            body.price !== undefined
                                ? body.price
                                : deal.price ?? deal.originalPrice,
                        discount:
                            body.discount !== undefined
                                ? body.discount
                                : deal.discount ?? deal.discountPercent,
                        discountPercent: body.discountPercent,
                        discountPrice: body.discountPrice,
                    });
                    if (pricing.error) {
                        return res.status(400).json({
                            success: false,
                            message: pricing.error,
                        });
                    }
                    update.price = pricing.price;
                    update.discount = pricing.discount;
                    update.originalPrice = pricing.price;
                    update.discountPercent = pricing.discount;
                    update.dealPrice = pricing.finalPrice;
                }

                if (body.discountType !== undefined) {
                    update.discountType = normalizeDiscountType(
                        body.discountType,
                        {
                            requiredWhenDiscount: true,
                            discount:
                                update.discount !== undefined
                                    ? update.discount
                                    : deal.discount ?? 0,
                        }
                    );
                }

                if (body.items !== undefined) {
                    update.items = normalizeDealItems(body.items, "deal");
                }
            }

            if (body.addons !== undefined) {
                update.addons = normalizeAddons(body.addons);
            }
            if (body.extras !== undefined) {
                update.extras = normalizeExtras(body.extras);
            }
            if (body.availableDays !== undefined) {
                update.availableDays = normalizeDays(body.availableDays);
            }
            if (body.allergens !== undefined) {
                update.allergens = normalizeAllergens(body.allergens);
            }
            if (body.tags !== undefined) {
                update.tags = normalizeCatalogTags(body.tags);
            }
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                message: parseError.message,
            });
        }

        if (
            body.tags !== undefined ||
            body.isFeatured !== undefined ||
            body.isRecommended !== undefined ||
            body.availabilityStatus !== undefined
        ) {
            const nextTags = mergeTagsWithFlags({
                tags:
                    update.tags !== undefined
                        ? update.tags
                        : deal.tags || [],
                isFeatured:
                    body.isFeatured !== undefined
                        ? parseBoolean(body.isFeatured, false)
                        : undefined,
                isRecommended:
                    body.isRecommended !== undefined
                        ? parseBoolean(body.isRecommended, false)
                        : undefined,
                availabilityStatus:
                    update.availabilityStatus !== undefined
                        ? update.availabilityStatus
                        : deal.availabilityStatus,
            });
            update.tags = nextTags;
            const synced = syncFlagsFromTags(nextTags);
            update.isFeatured = synced.isFeatured;
            update.isRecommended = synced.isRecommended;
            if (synced.availabilityStatus) {
                update.availabilityStatus = synced.availabilityStatus;
            }
        }

        const nextStart =
            update.startDate !== undefined ? update.startDate : deal.startDate;
        const nextEnd =
            update.endDate !== undefined ? update.endDate : deal.endDate;

        if (nextStart && nextEnd && nextEnd < nextStart) {
            return res.status(400).json({
                success: false,
                message: "End date must be after start date",
            });
        }

        if (
            body.showAllBranches !== undefined ||
            body.branchId ||
            body.branchName
        ) {
            const scope = await resolveCatalogWriteScope(req);

            if (scope.error) {
                return res.status(scope.error.status).json({
                    success: false,
                    message: scope.error.message,
                });
            }

            update.showAllBranches = scope.showAllBranches;
            update.branchId = scope.branchId;
            update.branchName = scope.branchName;
        }

        const nextSlug = update.slug || deal.slug;
        const nextSku = update.sku || deal.sku;
        const nextShowAll =
            update.showAllBranches !== undefined
                ? update.showAllBranches
                : deal.showAllBranches;
        const nextBranchId =
            update.branchId !== undefined ? update.branchId : deal.branchId;

        if (
            update.slug !== undefined ||
            update.showAllBranches !== undefined ||
            update.branchId !== undefined
        ) {
            const duplicate = await Deal.findOne({
                _id: { $ne: deal._id },
                merchantId: owner._id,
                slug: nextSlug,
                showAllBranches: nextShowAll,
                branchId: nextBranchId,
            });

            if (duplicate) {
                return res.status(409).json({
                    success: false,
                    message: "Deal already exists for this branch scope",
                });
            }
        }

        if (
            update.sku !== undefined ||
            update.showAllBranches !== undefined ||
            update.branchId !== undefined
        ) {
            const skuDup = await Deal.findOne({
                _id: { $ne: deal._id },
                merchantId: owner._id,
                sku: nextSku,
                showAllBranches: nextShowAll,
                branchId: nextBranchId,
            });

            if (skuDup) {
                return res.status(409).json({
                    success: false,
                    message: "SKU already exists for this branch scope",
                });
            }

            if (nextShowAll === true) {
                const otherSku = await Deal.findOne({
                    _id: { $ne: deal._id },
                    merchantId: owner._id,
                    sku: nextSku,
                });
                if (otherSku) {
                    return res.status(409).json({
                        success: false,
                        message:
                            "SKU already exists on another branch. Change SKU before all-branches update",
                    });
                }
            }
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No deal fields provided to update",
            });
        }

        Object.assign(deal, update);
        await deal.save();

        const merchantBranches = await getMerchantBranches(owner._id);
        const liveAllBranches = { branches: merchantBranches };
        const formattedDeal = formatDeal(deal, liveAllBranches);

        return res.status(200).json({
            success: true,
            message: "Deal updated successfully",
            frontendDomainUrl: owner.frontendDomainUrl,
            showAllBranches: deal.showAllBranches === true,
            branch: formattedDeal.branch,
            deal: formattedDeal,
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Deal already exists for this branch scope",
            });
        }

        console.error("Update deal error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update deal",
        });
    }
};

export default updateDeal;
