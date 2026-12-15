import Category from "../../../models/restaurantModels/category.js";
import Product from "../../../models/restaurantModels/product.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import formatProduct from "../../../utils/restaurantUtils/formatProduct.js";
import { moveProductBetweenCategories } from "../../../utils/restaurantUtils/syncCategoryProducts.js";
import {
    assertCatalogPermission,
    parseBoolean,
    getCatalogActor,
    getMerchantBranchNames,
    getMerchantBranches,
    normalizeBranchNameList,
    resolveCatalogWriteScope,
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
import {
    normalizeVariants,
    normalizeAddons,
    normalizeExtras,
    normalizeImageUrl,
    normalizeDays,
    normalizeAllergens,
    normalizeDiscountType,
    syncProductPriceFromVariants,
    stripVariantHelpers,
} from "./createProduct.js";
import { loadCatalogCreatorProfiles } from "../../../utils/restaurantUtils/catalogCreatorMeta.js";
import { resolvePricing } from "../../../utils/restaurantUtils/productPricing.js";

/**
 * PUT product — same fields / pricing / branch rules as POST create.
 * Only sent fields are updated (partial update supported).
 */
const updateProduct = async (req, res) => {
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
            "products"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        const product = await Product.findOne({
            _id: req.params.id,
            merchantId: owner._id,
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        const body = req.body || {};
        const update = {};
        let expanded = false;
        let narrowed = false;
        let expandedFromBranchIds = [];

        // ── Category (same rules as create) ───────────────────────────
        let category = await Category.findById(product.categoryId);

        if (body.categoryId !== undefined) {
            const nextCategory = await Category.findOne({
                _id: body.categoryId,
                merchantId: owner._id,
            });

            if (!nextCategory) {
                return res.status(404).json({
                    success: false,
                    message: "Category not found for this restaurant",
                });
            }

            category = nextCategory;
            update.categoryId = nextCategory._id;
        }

        if (!category) {
            return res.status(404).json({
                success: false,
                message: "Category not found for this restaurant",
            });
        }

        // ── Branch scope (same as create when scope fields sent) ─────
        const scopeFieldsSent =
            body.showAllBranches !== undefined ||
            body.branchId !== undefined ||
            body.branchName !== undefined;

        if (scopeFieldsSent) {
            const scope = await resolveCatalogWriteScope(req);

            if (scope.error) {
                return res.status(scope.error.status).json({
                    success: false,
                    message: scope.error.message,
                });
            }

            let productShowAll = false;
            let productBranchId = scope.branchId;
            let productBranchName = normalizeBranchNameList(scope.branchName);

            if (category.showAllBranches === true) {
                if (scope.showAllBranches === true) {
                    productShowAll = true;
                    productBranchId = null;
                    productBranchName = await getMerchantBranchNames(owner._id);

                    if (!productBranchName.length) {
                        productBranchName = normalizeBranchNameList(
                            category.branchName
                        );
                    }

                    if (productBranchName.length) {
                        await Category.updateOne(
                            { _id: category._id },
                            { $set: { branchName: productBranchName } }
                        );
                    }
                } else {
                    if (!scope.branchId) {
                        return res.status(400).json({
                            success: false,
                            message:
                                "Branch is required when product is not for all branches",
                        });
                    }

                    productShowAll = false;
                    productBranchId = scope.branchId;
                    productBranchName = normalizeBranchNameList(
                        scope.branchName
                    );
                }
            } else {
                if (scope.showAllBranches === true) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Category is not enabled for all branches. Product cannot be shown in all branches",
                    });
                }

                const categoryVisible =
                    String(category.branchId) === String(scope.branchId);

                if (!categoryVisible) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Selected category is not available for this branch",
                    });
                }

                productShowAll = false;
                productBranchId = category.branchId;
                productBranchName = normalizeBranchNameList(
                    category.branchName?.length
                        ? category.branchName
                        : scope.branchName
                );
            }

            update.showAllBranches = productShowAll;
            update.branchId = productBranchId;
            update.branchName = productBranchName;
        } else if (update.categoryId !== undefined) {
            // Category changed but no explicit branch fields:
            // branch-only category → force product onto that category branch
            if (category.showAllBranches !== true) {
                if (product.showAllBranches === true) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Category is not enabled for all branches. Product cannot be shown in all branches",
                    });
                }

                update.showAllBranches = false;
                update.branchId = category.branchId;
                update.branchName = normalizeBranchNameList(
                    category.branchName
                );
            }
        }

        // ── Core fields (same as create) ──────────────────────────────
        if (body.name !== undefined) {
            const trimmedName = String(body.name).trim();
            if (!trimmedName) {
                return res.status(400).json({
                    success: false,
                    message: "Product name is required",
                });
            }
            update.name = trimmedName;
            if (body.slug === undefined) {
                update.slug = toBussinessSlug(trimmedName);
            }
        }

        if (body.slug !== undefined) {
            const normalizedSlug = toBussinessSlug(body.slug);
            if (!normalizedSlug) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid product slug",
                });
            }
            update.slug = normalizedSlug;
        }

        if (body.sku !== undefined) {
            const normalizedSku = String(body.sku).trim().toUpperCase();
            if (!normalizedSku) {
                return res.status(400).json({
                    success: false,
                    message: "SKU is required",
                });
            }
            update.sku = normalizedSku;
        }

        if (body.description !== undefined) {
            update.description = String(body.description || "").trim();
        }

        if (
            body.price !== undefined ||
            body.discount !== undefined ||
            body.discountPercent !== undefined ||
            body.discountPrice !== undefined
        ) {
            // Only apply top-level price when not switching to / already using variants
            // (variants block below overrides this when variants are sent)
            const pricing = resolvePricing({
                price:
                    body.price !== undefined ? body.price : product.price,
                discount:
                    body.discount !== undefined
                        ? body.discount
                        : body.discountPercent !== undefined
                          ? body.discountPercent
                          : body.discountPrice !== undefined
                            ? body.discountPrice
                            : product.discount ?? 0,
            });

            if (pricing.error) {
                return res.status(400).json({
                    success: false,
                    message: pricing.error,
                });
            }

            update.price = pricing.price;
            update.discount = pricing.discount;

            try {
                update.discountType = normalizeDiscountType(
                    body.discountType !== undefined
                        ? body.discountType
                        : product.discountType,
                    {
                        requiredWhenDiscount: true,
                        discount: pricing.discount,
                    }
                );
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                });
            }
        } else if (body.discountType !== undefined) {
            try {
                update.discountType = normalizeDiscountType(body.discountType, {
                    requiredWhenDiscount: true,
                    discount: product.discount ?? 0,
                });
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                });
            }
        }

        if (body.availabilityStatus !== undefined) {
            const status = String(body.availabilityStatus).trim().toLowerCase();
            if (
                !["available", "out_of_stock", "unavailable"].includes(status)
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Availability status must be available, out_of_stock or unavailable",
                });
            }
            update.availabilityStatus = status;
        }

        // Product-level meta only in simple mode (no variants)
        const existingHasVariants = (product.variants || []).length > 0;

        if (body.isActive !== undefined) {
            update.isActive = parseBoolean(body.isActive, product.isActive);
        }

        if (body.sort !== undefined || body.displayOrder !== undefined) {
            const sortValue = Number(
                body.sort !== undefined ? body.sort : body.displayOrder
            );
            update.displayOrder = Number.isNaN(sortValue) ? 0 : sortValue;
        }

        try {
            if (body.variants !== undefined) {
                const variants = normalizeVariants(body.variants);
                update.variants = stripVariantHelpers(variants);

                if (variants.length) {
                    const productPricing =
                        syncProductPriceFromVariants(variants);
                    update.price = productPricing.price;
                    update.discount = productPricing.discount;
                    update.discountType = productPricing.discountType || "";
                    // Clear product-level fields — they live on each variant
                    update.calories = null;
                    update.preparationTime = null;
                    update.availableDays = [];
                    update.availableFrom = "";
                    update.availableTo = "";
                    update.recipe = "";
                    update.notes = "";
                    update.allergens = [];
                } else {
                    // Cleared variants → simple mode
                    if (body.price === undefined && update.price === undefined) {
                        const pricing = resolvePricing({
                            price: product.price,
                            discount: product.discount ?? 0,
                        });
                        if (pricing.error) {
                            return res.status(400).json({
                                success: false,
                                message:
                                    "Simple price is required when variants are empty",
                            });
                        }
                        update.price = pricing.price;
                        update.discount = pricing.discount;
                    }

                    if (body.calories !== undefined) {
                        update.calories =
                            body.calories === "" || body.calories === null
                                ? null
                                : Number(body.calories);
                    }

                    if (body.preparationTime !== undefined) {
                        update.preparationTime =
                            body.preparationTime === "" ||
                            body.preparationTime === null
                                ? null
                                : Number(body.preparationTime);
                    }

                    if (body.availableFrom !== undefined) {
                        update.availableFrom = String(
                            body.availableFrom || ""
                        ).trim();
                    }
                    if (body.availableTo !== undefined) {
                        update.availableTo = String(
                            body.availableTo || ""
                        ).trim();
                    }
                    if (body.recipe !== undefined) {
                        update.recipe = String(body.recipe || "").trim();
                    }
                    if (body.notes !== undefined) {
                        update.notes = String(body.notes || "").trim();
                    }
                    if (body.availableDays !== undefined) {
                        update.availableDays = normalizeDays(
                            body.availableDays
                        );
                    }
                    if (body.allergens !== undefined) {
                        update.allergens = normalizeAllergens(body.allergens);
                    }
                }
            } else if (!existingHasVariants) {
                // Simple product — allow product-level meta updates
                if (body.calories !== undefined) {
                    update.calories =
                        body.calories === "" || body.calories === null
                            ? null
                            : Number(body.calories);
                }
                if (body.preparationTime !== undefined) {
                    update.preparationTime =
                        body.preparationTime === "" ||
                        body.preparationTime === null
                            ? null
                            : Number(body.preparationTime);
                }
                if (body.availableFrom !== undefined) {
                    update.availableFrom = String(
                        body.availableFrom || ""
                    ).trim();
                }
                if (body.availableTo !== undefined) {
                    update.availableTo = String(body.availableTo || "").trim();
                }
                if (body.recipe !== undefined) {
                    update.recipe = String(body.recipe || "").trim();
                }
                if (body.notes !== undefined) {
                    update.notes = String(body.notes || "").trim();
                }
                if (body.availableDays !== undefined) {
                    update.availableDays = normalizeDays(body.availableDays);
                }
                if (body.allergens !== undefined) {
                    update.allergens = normalizeAllergens(body.allergens);
                }
            }

            if (body.addons !== undefined) {
                update.addons = normalizeAddons(body.addons);
            }
            if (body.extras !== undefined) {
                update.extras = normalizeExtras(body.extras);
            }
            if (body.image !== undefined || body.img !== undefined) {
                update.image = normalizeImageUrl(
                    body.image !== undefined ? body.image : body.img
                );
            }
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                message: parseError.message,
            });
        }

        // Tags / flags (same merge as create)
        if (
            body.tags !== undefined ||
            body.isFeatured !== undefined ||
            body.isRecommended !== undefined ||
            update.availabilityStatus !== undefined
        ) {
            const nextTags =
                body.tags !== undefined
                    ? normalizeCatalogTags(body.tags)
                    : product.tags || [];

            const tags = mergeTagsWithFlags({
                tags: nextTags,
                isFeatured:
                    body.isFeatured !== undefined
                        ? parseBoolean(body.isFeatured, false)
                        : product.isFeatured,
                isRecommended:
                    body.isRecommended !== undefined
                        ? parseBoolean(body.isRecommended, false)
                        : product.isRecommended,
                availabilityStatus:
                    update.availabilityStatus || product.availabilityStatus,
            });
            const synced = syncFlagsFromTags(tags);

            update.tags = tags;
            update.isFeatured = synced.isFeatured;
            update.isRecommended = synced.isRecommended;
            if (synced.availabilityStatus) {
                update.availabilityStatus = synced.availabilityStatus;
            }
        }

        const nextSku = update.sku || product.sku;
        const nextSlug = update.slug || product.slug;
        const nextShowAll =
            update.showAllBranches !== undefined
                ? update.showAllBranches === true
                : product.showAllBranches === true;
        const nextBranchId =
            update.branchId !== undefined ? update.branchId : product.branchId;

        const wasAll = product.showAllBranches === true;
        const wasBranchId = product.branchId
            ? String(product.branchId)
            : null;

        const sameSkuOthers = await Product.find({
            _id: { $ne: product._id },
            merchantId: owner._id,
            sku: nextSku,
        });

        const conflicts = sameSkuOthers.map((item) => ({
            productId: item._id,
            name: item.name,
            showAllBranches: item.showAllBranches === true,
            branchId: item.branchId || null,
            branchName: Array.isArray(item.branchName)
                ? item.branchName
                : item.branchName
                  ? [item.branchName]
                  : [],
        }));

        const otherAllBranchSku = sameSkuOthers.find(
            (item) => item.showAllBranches === true
        );

        // Moving THIS product to all branches while SKU exists on other singles → block
        if (nextShowAll) {
            if (sameSkuOthers.length > 0) {
                return res.status(409).json({
                    success: false,
                    message:
                        "SKU already exists on another branch. Change SKU before moving to all branches",
                    conflicts,
                });
            }
            if (!wasAll) expanded = true;
        } else if (otherAllBranchSku) {
            // Another product already owns this SKU on all-branches
            return res.status(409).json({
                success: false,
                message:
                    "SKU already exists on all branches. Change SKU or edit that product",
                productId: otherAllBranchSku._id,
                conflicts,
            });
        } else {
            // Single-branch update / Renala → DHA:
            // same SKU on a DIFFERENT branch is OK; only same target branch blocks
            const sameBranchSku = sameSkuOthers.find(
                (item) =>
                    item.showAllBranches !== true &&
                    String(item.branchId || "") === String(nextBranchId || "")
            );

            if (sameBranchSku) {
                return res.status(409).json({
                    success: false,
                    message:
                        "SKU already exists for this branch. Change SKU",
                    productId: sameBranchSku._id,
                });
            }

            if (wasAll) narrowed = true;
        }

        if (
            update.slug !== undefined ||
            update.showAllBranches !== undefined ||
            update.branchId !== undefined
        ) {
            const existingSlug = await Product.findOne({
                _id: { $ne: product._id },
                merchantId: owner._id,
                slug: nextSlug,
                showAllBranches: nextShowAll,
                branchId: nextBranchId,
            });

            if (existingSlug) {
                update.slug = `${nextSlug}-${String(product._id).slice(-6)}`;
            }
        }

        const branchMoved =
            !nextShowAll &&
            !wasAll &&
            wasBranchId &&
            nextBranchId &&
            wasBranchId !== String(nextBranchId);

        const previousCategoryId = product.categoryId;

        Object.assign(product, update);
        await product.save();

        await moveProductBetweenCategories({
            fromCategoryId: previousCategoryId,
            toCategoryId: product.categoryId,
            product,
        });

        const responseCategory =
            (await Category.findById(product.categoryId)) || category;
        const merchantBranches = await getMerchantBranches(owner._id);
        const liveAllBranches = { branches: merchantBranches };
        const formattedProduct = formatProduct(
            product,
            responseCategory,
            await loadCatalogCreatorProfiles([product]),
            liveAllBranches
        );

        let message = "Product updated successfully";
        if (expanded) {
            message = "Product moved to all branches";
        } else if (narrowed) {
            message = "Product moved from all branches to selected branch";
        } else if (branchMoved) {
            message = "Product moved to selected branch";
        }

        return res.status(200).json({
            success: true,
            message,
            frontendDomainUrl: owner.frontendDomainUrl,
            showAllBranches: product.showAllBranches === true,
            expanded,
            narrowed,
            branchMoved,
            expandedFromBranchIds,
            branch: formattedProduct.branch,
            product: formattedProduct,
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "Product SKU or slug already exists for this branch scope",
            });
        }

        console.error("Update product error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to update product",
        });
    }
};

export default updateProduct;
