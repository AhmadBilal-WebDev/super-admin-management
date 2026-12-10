/**
 * Product / variant pricing:
 * - price = base price (e.g. 499)
 * - discount = percent off (e.g. 10 → 10% off)
 * - finalPrice = price - (price * discount / 100)
 * - discount 0 / null / undefined → no discount, finalPrice = price
 */

const toMoney = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100) / 100;
};

const toDiscountPercent = (value) => {
    if (value === undefined || value === null || value === "") {
        return { value: 0 };
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        return { error: "Discount must be a percent between 0 and 100" };
    }
    return { value: Math.round(n * 10) / 10 };
};

/**
 * Accepts body aliases: discount | discountPercent | discountPrice(as %)
 */
const pickDiscountInput = (input = {}) => {
    if (input.discount !== undefined) return input.discount;
    if (input.discountPercent !== undefined) return input.discountPercent;
    // legacy: if someone still sends discountPrice as "10 off percent"
    if (input.discountPrice !== undefined) return input.discountPrice;
    return undefined;
};

/**
 * @returns {{
 *   price: number,
 *   discount: number,
 *   finalPrice: number,
 *   hasDiscount: boolean,
 *   discountAmount: number,
 *   discountPercent: number,
 *   error?: string
 * }}
 */
const resolvePricing = ({ price, discount, discountPercent, discountPrice } = {}) => {
    const original = toMoney(price);
    if (original === null) {
        return {
            error: "Valid price is required",
            price: 0,
            discount: 0,
            finalPrice: 0,
            hasDiscount: false,
            discountAmount: 0,
            discountPercent: 0,
        };
    }

    const discountRaw = pickDiscountInput({
        discount,
        discountPercent,
        discountPrice,
    });
    const parsed = toDiscountPercent(discountRaw);
    if (parsed.error) {
        return {
            error: parsed.error,
            price: original,
            discount: 0,
            finalPrice: original,
            hasDiscount: false,
            discountAmount: 0,
            discountPercent: 0,
        };
    }

    const percent = parsed.value;
    const hasDiscount = percent > 0;
    const discountAmount = hasDiscount
        ? Math.round(((original * percent) / 100) * 100) / 100
        : 0;
    const finalPrice = hasDiscount
        ? Math.round((original - discountAmount) * 100) / 100
        : original;

    return {
        price: original,
        discount: percent,
        finalPrice: finalPrice < 0 ? 0 : finalPrice,
        hasDiscount,
        discountAmount,
        discountPercent: percent,
    };
};

const formatPricingFields = (doc = {}) =>
    resolvePricing({
        price: doc.price,
        discount:
            doc.discount !== undefined && doc.discount !== null
                ? doc.discount
                : doc.discountPercent !== undefined &&
                    doc.discountPercent !== null
                  ? doc.discountPercent
                  : 0,
    });

const formatVariantPricing = (variant = {}) =>
    resolvePricing({
        price: variant.price,
        discount:
            variant.discount !== undefined && variant.discount !== null
                ? variant.discount
                : variant.discountPercent !== undefined &&
                    variant.discountPercent !== null
                  ? variant.discountPercent
                  : 0,
    });

const DAY_NAMES = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
];

const getZonedParts = (date, timeZone = "Asia/Karachi") => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const map = {};
    for (const p of parts) {
        if (p.type !== "literal") map[p.type] = p.value;
    }

    const weekdayMap = {
        Sun: "sunday",
        Mon: "monday",
        Tue: "tuesday",
        Wed: "wednesday",
        Thu: "thursday",
        Fri: "friday",
        Sat: "saturday",
    };

    return {
        weekday: weekdayMap[map.weekday] || DAY_NAMES[date.getDay()],
        hour: Number(map.hour),
        minute: Number(map.minute),
    };
};

const parseHmToMinutes = (value) => {
    const text = String(value || "").trim();
    if (!text) return null;
    const match = text.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
};

const assertProductPurchasable = (
    product,
    { now = new Date(), timeZone = "Asia/Karachi" } = {}
) => {
    if (!product) {
        return { ok: false, message: "Product not found" };
    }

    if (product.isActive === false) {
        return { ok: false, message: `${product.name} is inactive` };
    }

    const status = String(product.availabilityStatus || "available")
        .trim()
        .toLowerCase();

    if (status !== "available") {
        return {
            ok: false,
            message: `${product.name} is ${status.replaceAll("_", " ")}`,
        };
    }

    const zoned = getZonedParts(now, timeZone);
    const days = Array.isArray(product.availableDays)
        ? product.availableDays.map((d) => String(d).trim().toLowerCase())
        : [];

    if (days.length && !days.includes(zoned.weekday)) {
        return {
            ok: false,
            message: `${product.name} is not available on ${zoned.weekday}`,
        };
    }

    const fromM = parseHmToMinutes(product.availableFrom);
    const toM = parseHmToMinutes(product.availableTo);
    const nowM = zoned.hour * 60 + zoned.minute;

    if (fromM !== null && toM !== null) {
        let inWindow = false;
        if (fromM <= toM) {
            inWindow = nowM >= fromM && nowM <= toM;
        } else {
            inWindow = nowM >= fromM || nowM <= toM;
        }

        if (!inWindow) {
            return {
                ok: false,
                message: `${product.name} is only available from ${product.availableFrom} to ${product.availableTo}`,
            };
        }
    }

    return { ok: true };
};

export {
    resolvePricing,
    formatPricingFields,
    formatVariantPricing,
    assertProductPurchasable,
    toMoney,
    toDiscountPercent,
    pickDiscountInput,
};

export default {
    resolvePricing,
    formatPricingFields,
    formatVariantPricing,
    assertProductPurchasable,
};
