import Category from "../../../models/restaurantModels/category.js";
import Product from "../../../models/restaurantModels/product.js";
import toBussinessSlug from "../../../utils/superadminUtils/toBussinessSlug.js";
import formatProduct from "../../../utils/restaurantUtils/formatProduct.js";
import { pushProductToCategory } from "../../../utils/restaurantUtils/syncCategoryProducts.js";
import {
    assertCatalogPermission,
    parseBoolean,
    parseJsonField,
    resolveCatalogWriteScope,
    getMerchantBranchNames,
    getMerchantBranches,
    normalizeBranchNameList,
} from "../../../utils/restaurantUtils/catalogScope.js";
import {
    buildCatalogCreatorMeta,
    loadCatalogCreatorProfiles,
} from "../../../utils/restaurantUtils/catalogCreatorMeta.js";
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

const normalizeImageUrl = (raw) => {
    if (raw === undefined || raw === null || raw === "") return "";
    if (Array.isArray(raw)) {
        return String(raw[0] || "").trim();
    }
    return String(raw).trim();
};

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

const normalizeDiscountType = (raw, { requiredWhenDiscount = false, discount = 0 } = {}) => {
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

        const calories =
            variant?.calories === undefined ||
            variant?.calories === null ||
            variant?.calories === ""
                ? null
                : Number(variant.calories);
        if (calories !== null && (Number.isNaN(calories) || calories < 0)) {
            throw new Error(`Invalid calories for variant "${name}"`);
        }

        const preparationTime =
            variant?.preparationTime === undefined ||
            variant?.preparationTime === null ||
            variant?.preparationTime === ""
                ? null
                : Number(variant.preparationTime);
        if (
            preparationTime !== null &&
            (Number.isNaN(preparationTime) || preparationTime < 0)
        ) {
            throw new Error(`Invalid preparationTime for variant "${name}"`);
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

        return {
            name,
            size: String(variant?.size || "").trim(),
            portion: String(variant?.portion || "").trim(),
            image: normalizeImageUrl(variant?.image || variant?.img),
            price: pricing.price,
            discount: pricing.discount,
            discountType,
            calories,
            preparationTime,
            availableDays: normalizeDays(
                variant?.availableDays ?? variant?.days
            ),
            availableFrom: String(
                variant?.availableFrom ?? variant?.hoursFrom ?? ""
            ).trim(),
            availableTo: String(
                variant?.availableTo ?? variant?.hoursTo ?? ""
            ).trim(),
            recipe: String(variant?.recipe || "").trim(),
            notes: String(variant?.notes || "").trim(),
            allergens: normalizeAllergens(variant?.allergens),
            sku: variant?.sku ? String(variant.sku).trim().toUpperCase() : "",
            isActive: parseBoolean(variant?.isActive, true),
            _finalPrice: pricing.finalPrice,
        };
    });
};

const stripVariantHelpers = (variants = []) =>
    variants.map(({ _finalPrice, ...variant }) => variant);

const syncProductPriceFromVariants = (variants = []) => {
    const active = variants.filter((v) => v.isActive !== false);
    const list = active.length ? active : variants;

    if (!list.length) {
        return { price: 0, discount: 0, discountType: "" };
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
        price: cheapest.price ?? 0,
        discount: cheapest.discount ?? 0,
        discountType: cheapest.discountType || "",
    };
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
            description: extra?.description
                ? String(extra.description).trim()
                : "",
            unit: normalizeAddonUnit(extra?.unit),
            unitQuantity: unitQuantity || 1,
            isActive: parseBoolean(extra?.isActive, true),
            isRequired: parseBoolean(extra?.isRequired, false),
            maxQuantity: Math.max(1, Number(extra?.maxQuantity) || 1),
        };
    });
};

const normalizeIngredients = (raw) => {
    if (raw === undefined || raw === null || raw === "") return [];

    const ingredients = parseJsonField(raw, []);
    if (!Array.isArray(ingredients)) {
        throw new Error("Ingredients must be an array");
    }

    return ingredients.map((item) => {
        const name = String(item?.name || "").trim();
        if (!name) throw new Error("Each ingredient must have a name");

        const quantity = Number(item?.quantity);
        if (Number.isNaN(quantity) || quantity < 0) {
            throw new Error(`Invalid quantity for ingredient "${name}"`);
        }

        return {
            name,
            quantity,
            unit: String(item?.unit || "pc").trim().toLowerCase() || "pc",
        };
    });
};

const createProduct = async (req, res) => {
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
            "products"
        );

        if (permissionCheck.error) {
            return res.status(permissionCheck.error.status).json({
                success: false,
                message: permissionCheck.error.message,
            });
        }

        const {
            name,
            categoryId,
            description,
            sku,
            price,
            discount,
            discountPercent,
            discountPrice,
            availabilityStatus,
            availableFrom,
            availableTo,
            stockQuantity,
            recipe,
            calories,
            preparationTime,
            notes,
            sort,
            displayOrder,
            slug,
        } = req.body;

        if (!name || !String(name).trim()) {
            return res.status(400).json({
                success: false,
                message: "Product name is required",
            });
        }

        if (!categoryId) {
            return res.status(400).json({
                success: false,
                message: "Category is required",
            });
        }

        if (!sku || !String(sku).trim()) {
            return res.status(400).json({
                success: false,
                message: "SKU is required",
            });
        }

        const category = await Category.findOne({
            _id: categoryId,
            merchantId: scope.owner._id,
        });

        if (!category) {
            return res.status(404).json({
                success: false,
                message: "Category not found for this restaurant",
            });
        }

        // Public category: product can be all-branches OR one branch.
        // Branch-specific category: product cannot be all-branches.
        let productShowAll = false;
        let productBranchId = scope.branchId;
        let productBranchName = normalizeBranchNameList(scope.branchName);

        if (category.showAllBranches === true) {
            if (scope.showAllBranches === true) {
                productShowAll = true;
                productBranchId = null;
                productBranchName = await getMerchantBranchNames(
                    scope.owner._id
                );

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
                // Public category + selected branch → product only for that branch
                if (!scope.branchId) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Branch is required when product is not for all branches",
                    });
                }

                productShowAll = false;
                productBranchId = scope.branchId;
                productBranchName = normalizeBranchNameList(scope.branchName);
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

        const trimmedName = String(name).trim();
        const normalizedSlug = toBussinessSlug(slug || trimmedName);
        const normalizedSku = String(sku).trim().toUpperCase();

        if (!normalizedSlug) {
            return res.status(400).json({
                success: false,
                message: "Product name must contain letters or numbers",
            });
        }

        const sameSkuProducts = await Product.find({
            merchantId: scope.owner._id,
            sku: normalizedSku,
        }).sort({ createdAt: 1 });

        const alreadyAllBranchSku = sameSkuProducts.find(
            (item) => item.showAllBranches === true
        );

        const conflictBranches = sameSkuProducts.map((item) => ({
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

        // SKU already on all-branches → cannot create another (single or all)
        if (alreadyAllBranchSku) {
            return res.status(409).json({
                success: false,
                message:
                    "SKU already exists on all branches. Change SKU or update that product",
                productId: alreadyAllBranchSku._id,
                conflicts: conflictBranches,
            });
        }

        if (productShowAll === true) {
            // All-branches create: same SKU on any single branch → block
            if (sameSkuProducts.length > 0) {
                return res.status(409).json({
                    success: false,
                    message:
                        "SKU already exists on another branch. Change SKU before adding to all branches",
                    conflicts: conflictBranches,
                });
            }
        } else {
            // Single-branch create: same SKU only blocked on SAME branch
            // Different branches may share the same SKU (Renala SKU-1 + DHA SKU-1 OK)
            const sameBranchSku = sameSkuProducts.find(
                (item) =>
                    item.showAllBranches !== true &&
                    String(item.branchId || "") === String(productBranchId || "")
            );

            if (sameBranchSku) {
                return res.status(409).json({
                    success: false,
                    message:
                        "SKU already exists for this branch. Change SKU to create a new product",
                    productId: sameBranchSku._id,
                });
            }
        }

        const status = String(availabilityStatus || "available")
            .trim()
            .toLowerCase();

        if (!["available", "out_of_stock", "unavailable"].includes(status)) {
            return res.status(400).json({
                success: false,
                message:
                    "Availability status must be available, out_of_stock or unavailable",
            });
        }

        let variants = [];
        let addons = [];
        let extras = [];
        let availableDays = [];
        let allergens = [];
        let tags = [];

        try {
            variants = normalizeVariants(req.body.variants);
            addons = normalizeAddons(req.body.addons);
            extras = normalizeExtras(req.body.extras);

            if (req.body.tags !== undefined) {
                tags = normalizeCatalogTags(req.body.tags);
            }
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                message: parseError.message,
            });
        }

        let productPrice = 0;
        let productDiscount = 0;
        let productDiscountType = "";
        let productCalories = null;
        let productPreparationTime = null;
        let productAvailableFrom = "";
        let productAvailableTo = "";
        let productRecipe = "";
        let productNotes = "";
        let storedVariants = [];

        if (variants.length) {
            // Variant mode: price/discount/calories/prep/hours/days/recipe/notes/allergens on each variant
            const productPricing = syncProductPriceFromVariants(variants);
            productPrice = productPricing.price;
            productDiscount = productPricing.discount;
            productDiscountType = productPricing.discountType || "";
            storedVariants = stripVariantHelpers(variants);
            availableDays = [];
            allergens = [];
        } else {
            // Simple mode: top-level price + meta fields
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
                productDiscountType = normalizeDiscountType(
                    req.body.discountType,
                    {
                        requiredWhenDiscount: true,
                        discount: pricing.discount,
                    }
                );
                availableDays = normalizeDays(req.body.availableDays);
                allergens = normalizeAllergens(req.body.allergens);
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                });
            }

            productPrice = pricing.price;
            productDiscount = pricing.discount;
            productAvailableFrom = availableFrom
                ? String(availableFrom).trim()
                : "";
            productAvailableTo = availableTo ? String(availableTo).trim() : "";
            productRecipe = recipe ? String(recipe).trim() : "";
            productNotes = notes ? String(notes).trim() : "";

            if (
                calories !== undefined &&
                calories !== null &&
                calories !== ""
            ) {
                const parsedCalories = Number(calories);
                if (Number.isNaN(parsedCalories) || parsedCalories < 0) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid calories",
                    });
                }
                productCalories = parsedCalories;
            }

            if (
                preparationTime !== undefined &&
                preparationTime !== null &&
                preparationTime !== ""
            ) {
                const parsedPrep = Number(preparationTime);
                if (Number.isNaN(parsedPrep) || parsedPrep < 0) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid preparationTime",
                    });
                }
                productPreparationTime = parsedPrep;
            }
        }

        tags = mergeTagsWithFlags({
            tags,
            isFeatured: parseBoolean(req.body.isFeatured, false),
            isRecommended: parseBoolean(req.body.isRecommended, false),
            availabilityStatus: status,
        });
        const synced = syncFlagsFromTags(tags);

        const sortValue =
            sort !== undefined && sort !== ""
                ? Number(sort)
                : displayOrder !== undefined && displayOrder !== ""
                  ? Number(displayOrder)
                  : 0;

        const productFields = {
            branchId: productBranchId,
            branchName: productBranchName,
            showAllBranches: productShowAll,
            categoryId: category._id,
            name: trimmedName,
            slug: normalizedSlug,
            sku: normalizedSku,
            description: description ? String(description).trim() : "",
            image: normalizeImageUrl(req.body.image || req.body.img),
            tags,
            price: productPrice,
            discount: productDiscount,
            discountType: productDiscountType,
            variants: storedVariants,
            addons,
            extras,
            availabilityStatus: synced.availabilityStatus || status,
            availableDays,
            availableFrom: productAvailableFrom,
            availableTo: productAvailableTo,
            ingredients: [],
            stockQuantity: 0,
            recipe: productRecipe,
            calories: productCalories,
            allergens,
            preparationTime: productPreparationTime,
            notes: productNotes,
            isFeatured: synced.isFeatured,
            isRecommended: synced.isRecommended,
            isActive: parseBoolean(req.body.isActive, true),
            displayOrder: Number.isNaN(sortValue) ? 0 : sortValue,
        };

        const existingSlug = await Product.findOne({
            merchantId: scope.owner._id,
            slug: normalizedSlug,
            showAllBranches: productShowAll,
            branchId: productBranchId,
        });

        if (existingSlug) {
            return res.status(409).json({
                success: false,
                message: "Product slug already exists for this branch scope",
            });
        }

        const product = await Product.create({
            merchantId: scope.owner._id,
            bussinessId: scope.owner.bussinessId,
            ...productFields,
            ...buildCatalogCreatorMeta(scope),
        });

        await pushProductToCategory(category._id, product);

        const responseCategory =
            (await Category.findById(product.categoryId)) || category;
        const creatorsMap = await loadCatalogCreatorProfiles([product]);
        const merchantBranches = await getMerchantBranches(scope.owner._id);
        const liveAllBranches = { branches: merchantBranches };
        const formattedProduct = formatProduct(
            product,
            responseCategory,
            creatorsMap,
            liveAllBranches
        );

        return res.status(201).json({
            success: true,
            message: "Product created successfully",
            frontendDomainUrl: scope.owner.frontendDomainUrl,
            showAllBranches: product.showAllBranches === true,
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

        console.error("Create product error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to create product",
        });
    }
};

export default createProduct;
export {
    normalizeVariants,
    normalizeAddons,
    normalizeExtras,
    normalizeIngredients,
    normalizeImageUrl,
    normalizeDays,
    normalizeAllergens,
    normalizeDiscountType,
    syncProductPriceFromVariants,
    stripVariantHelpers,
};
