/**
 * Two-step payment selection for checkout → place order:
 * 1) paymentType: online | cod
 * 2) paymentMethod: option under that type
 */

const PAYMENT_OPTIONS = [
    {
        type: "online",
        label: "Pay Online First",
        description: "Pay now before your order is prepared",
        methods: [
            { key: "jazzcash", label: "JazzCash" },
            { key: "easypaisa", label: "EasyPaisa" },
            { key: "card", label: "Card (Debit / Credit)" },
            { key: "wallet", label: "Wallet" },
        ],
    },
    {
        type: "cod",
        label: "Pay on Delivery / Pickup",
        description: "Pay when you receive the order",
        methods: [
            { key: "cash", label: "Cash" },
            { key: "card_swipe", label: "Card Swipe" },
            { key: "other", label: "Other" },
        ],
    },
];

const PAYMENT_TYPES = PAYMENT_OPTIONS.map((item) => item.type);

const ALL_PAYMENT_METHODS = [
    ...new Set(
        PAYMENT_OPTIONS.flatMap((group) => group.methods.map((m) => m.key))
    ),
];

const getMethodsForType = (paymentType) => {
    const group = PAYMENT_OPTIONS.find(
        (item) => item.type === String(paymentType || "").trim().toLowerCase()
    );
    return group ? group.methods : [];
};

const normalizePaymentSelection = ({ paymentType, paymentMethod } = {}) => {
    const type = String(paymentType || "")
        .trim()
        .toLowerCase();
    const method = String(paymentMethod || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");

    if (!type) {
        return {
            error: "paymentType is required (online or cod)",
        };
    }

    if (!PAYMENT_TYPES.includes(type)) {
        return {
            error: `Invalid paymentType "${paymentType}". Use: online, cod`,
        };
    }

    if (!method) {
        return {
            error: `paymentMethod is required for paymentType "${type}"`,
            paymentType: type,
            allowedMethods: getMethodsForType(type).map((m) => m.key),
        };
    }

    const allowed = getMethodsForType(type).map((m) => m.key);
    if (!allowed.includes(method)) {
        return {
            error: `Invalid paymentMethod "${paymentMethod}" for paymentType "${type}". Use: ${allowed.join(", ")}`,
            paymentType: type,
            allowedMethods: allowed,
        };
    }

    const group = PAYMENT_OPTIONS.find((item) => item.type === type);
    const methodMeta = group.methods.find((m) => m.key === method);

    return {
        paymentType: type,
        paymentMethod: method,
        paymentTypeLabel: group.label,
        paymentMethodLabel: methodMeta?.label || method,
        payFirst: type === "online",
    };
};

export {
    PAYMENT_OPTIONS,
    PAYMENT_TYPES,
    ALL_PAYMENT_METHODS,
    getMethodsForType,
    normalizePaymentSelection,
};
export default PAYMENT_OPTIONS;
