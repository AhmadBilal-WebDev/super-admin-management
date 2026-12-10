import { hasRestaurantSidebarPath } from "./hasSidebarButton.js";

/** Role name helpers — only for labeling staff pools, NOT for granting sections */
const isChefRole = (roleName = "") =>
    /chef|cook|kitchen/i.test(String(roleName || "").trim());

const isRiderRole = (roleName = "") =>
    /rider|delivery|driver|courier/i.test(String(roleName || "").trim());

const hasAnyPath = (account, pathList) =>
    pathList.some((keys) => hasRestaurantSidebarPath(account, ...keys));

/**
 * Overview sections = sidebar buttons ONLY.
 * - Owner → everything
 * - Staff/manager → only allowed sidebar keys (no role-name shortcuts)
 *
 * Mapping:
 *  orders   → dashboard/overview|analytics|reports OR operations/orders
 *  income   → dashboard/overview|analytics|reports
 *  kitchen  → operations/kitchendisplay
 *  delivery → operations/opsdelivery OR delivery OR delivery/deliveryriders|zones
 */
const resolveOverviewPermissions = ({ accountType, account }) => {
    const isOwner = accountType === "owner";

    if (isOwner) {
        return {
            canAccessApi: true,
            canViewOverview: true,
            canViewOrders: true,
            canViewIncome: true,
            canViewKitchen: true,
            canViewDelivery: true,
            selfOnlyKitchen: false,
            selfOnlyDelivery: false,
            grantedBy: {
                orders: ["owner"],
                income: ["owner"],
                kitchen: ["owner"],
                delivery: ["owner"],
            },
        };
    }

    const dashboardPaths = [
        ["dashboard", "overview"],
        ["dashboard", "analytics"],
        ["dashboard", "reports"],
        ["dashboard"],
    ];

    const orderPaths = [
        ...dashboardPaths,
        ["operations", "orders"],
    ];

    const incomePaths = [...dashboardPaths];

    const kitchenPaths = [["operations", "kitchendisplay"]];

    const deliveryPaths = [
        ["operations", "opsdelivery"],
        ["delivery"],
        ["delivery", "deliveryriders"],
        ["delivery", "deliveryzones"],
    ];

    const canViewOrders = hasAnyPath(account, orderPaths);
    const canViewIncome = hasAnyPath(account, incomePaths);
    const canViewKitchen = hasAnyPath(account, kitchenPaths);
    const canViewDelivery = hasAnyPath(account, deliveryPaths);
    const canViewOverview = hasAnyPath(account, dashboardPaths);

    const canAccessApi =
        canViewOverview ||
        canViewOrders ||
        canViewIncome ||
        canViewKitchen ||
        canViewDelivery;

    return {
        canAccessApi,
        canViewOverview,
        canViewOrders,
        canViewIncome,
        canViewKitchen,
        canViewDelivery,
        // Never infer from roleName — sidebar only
        selfOnlyKitchen: false,
        selfOnlyDelivery: false,
        grantedBy: {
            orders: canViewOrders ? ["sidebar"] : [],
            income: canViewIncome ? ["sidebar"] : [],
            kitchen: canViewKitchen ? ["sidebar"] : [],
            delivery: canViewDelivery ? ["sidebar"] : [],
        },
    };
};

export {
    isChefRole,
    isRiderRole,
    resolveOverviewPermissions,
};
export default resolveOverviewPermissions;
