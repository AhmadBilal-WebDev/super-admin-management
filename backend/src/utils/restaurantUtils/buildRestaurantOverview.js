import mongoose from "mongoose";
import Order from "../../models/restaurantModels/order.js";
import Staff from "../../models/restaurantModels/staff.js";
import { isChefRole, isRiderRole } from "./overviewPermissions.js";

const REVENUE_STATUSES = ["delivered", "completed"];
const ACCEPTED_STATUSES = [
    "confirmed",
    "kitchen_accepted",
    "preparing",
    "packing",
    "ready",
    "awaiting_delivery",
    "delivery_assigned",
    "out_for_delivery",
    "delivered",
    "completed",
];
const CHEF_BUSY = [
    "confirmed",
    "kitchen_accepted",
    "preparing",
    "packing",
    "ready",
];
const RIDER_BUSY = ["delivery_assigned", "out_for_delivery"];

const msToMinutes = (ms) => {
    if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
    return Math.round((ms / 60000) * 10) / 10;
};

const emptyCounts = () => ({
    totalOrders: 0,
    pending: 0,
    accepted: 0,
    rejected: 0,
    cancelled: 0,
    delivered: 0,
    completed: 0,
    inKitchen: 0,
    outForDelivery: 0,
    byStatus: {},
});

const emptyIncome = () => ({
    currency: "PKR",
    orderCount: 0,
    revenue: 0,
});

const staffDisplayName = (s) =>
    `${s.firstName || ""} ${s.lastName || ""}`.trim() || s.roleName || "Staff";

const buildBranchMatch = (baseMatch, branchFilter) => {
    const match = { ...baseMatch };
    if (branchFilter) {
        Object.assign(match, branchFilter);
    }
    return match;
};

const aggregatePeriodStats = async (match, from, to) => {
    const rows = await Order.aggregate([
        {
            $match: {
                ...match,
                createdAt: { $gte: from, $lt: to },
            },
        },
        {
            $group: {
                _id: "$status",
                count: { $sum: 1 },
                revenue: {
                    $sum: {
                        $cond: [
                            { $in: ["$status", REVENUE_STATUSES] },
                            { $ifNull: ["$grandTotal", 0] },
                            0,
                        ],
                    },
                },
                revenueOrders: {
                    $sum: {
                        $cond: [
                            { $in: ["$status", REVENUE_STATUSES] },
                            1,
                            0,
                        ],
                    },
                },
            },
        },
    ]);

    const counts = emptyCounts();
    const income = emptyIncome();

    for (const row of rows) {
        const status = row._id || "unknown";
        const count = row.count || 0;
        counts.byStatus[status] = count;
        counts.totalOrders += count;

        if (status === "pending") counts.pending += count;
        if (status === "rejected") counts.rejected += count;
        if (status === "cancelled") counts.cancelled += count;
        if (status === "delivered") counts.delivered += count;
        if (status === "completed") counts.completed += count;
        if (status === "out_for_delivery") counts.outForDelivery += count;
        if (
            [
                "kitchen_accepted",
                "preparing",
                "packing",
                "ready",
            ].includes(status)
        ) {
            counts.inKitchen += count;
        }
        if (ACCEPTED_STATUSES.includes(status)) {
            counts.accepted += count;
        }

        income.revenue += row.revenue || 0;
        income.orderCount += row.revenueOrders || 0;
    }

    income.revenue = Math.round(income.revenue * 100) / 100;

    return { counts, income };
};

const aggregateTiming = async (match, from, to) => {
    const rows = await Order.aggregate([
        {
            $match: {
                ...match,
                createdAt: { $gte: from, $lt: to },
            },
        },
        {
            $project: {
                acceptMs: {
                    $cond: [
                        { $and: ["$confirmedAt", "$createdAt"] },
                        { $subtract: ["$confirmedAt", "$createdAt"] },
                        null,
                    ],
                },
                kitchenAcceptMs: {
                    $cond: [
                        { $and: ["$kitchenAcceptedAt", "$confirmedAt"] },
                        {
                            $subtract: [
                                "$kitchenAcceptedAt",
                                "$confirmedAt",
                            ],
                        },
                        null,
                    ],
                },
                prepareMs: {
                    $cond: [
                        { $and: ["$readyAt", "$preparingAt"] },
                        { $subtract: ["$readyAt", "$preparingAt"] },
                        null,
                    ],
                },
                deliveryMs: {
                    $cond: [
                        { $and: ["$deliveredAt", "$outForDeliveryAt"] },
                        {
                            $subtract: [
                                "$deliveredAt",
                                "$outForDeliveryAt",
                            ],
                        },
                        null,
                    ],
                },
                totalFulfillMs: {
                    $cond: [
                        { $and: ["$deliveredAt", "$createdAt"] },
                        { $subtract: ["$deliveredAt", "$createdAt"] },
                        null,
                    ],
                },
            },
        },
        {
            $group: {
                _id: null,
                avgAcceptMs: { $avg: "$acceptMs" },
                avgKitchenAcceptMs: { $avg: "$kitchenAcceptMs" },
                avgPrepareMs: { $avg: "$prepareMs" },
                avgDeliveryMs: { $avg: "$deliveryMs" },
                avgTotalFulfillMs: { $avg: "$totalFulfillMs" },
                samplesAccept: {
                    $sum: { $cond: [{ $ne: ["$acceptMs", null] }, 1, 0] },
                },
                samplesDelivery: {
                    $sum: {
                        $cond: [{ $ne: ["$deliveryMs", null] }, 1, 0],
                    },
                },
                samplesTotal: {
                    $sum: {
                        $cond: [{ $ne: ["$totalFulfillMs", null] }, 1, 0],
                    },
                },
            },
        },
    ]);

    const row = rows[0] || {};
    return {
        avgAcceptMinutes: msToMinutes(row.avgAcceptMs),
        avgKitchenAcceptMinutes: msToMinutes(row.avgKitchenAcceptMs),
        avgPrepareMinutes: msToMinutes(row.avgPrepareMs),
        avgDeliveryMinutes: msToMinutes(row.avgDeliveryMs),
        avgTotalFulfillMinutes: msToMinutes(row.avgTotalFulfillMs),
        samples: {
            accept: row.samplesAccept || 0,
            delivery: row.samplesDelivery || 0,
            totalFulfill: row.samplesTotal || 0,
        },
        note: "Averages in minutes for orders created in this period",
    };
};

const aggregateStaffWorkload = async ({
    match,
    from,
    to,
    fieldId,
    fieldName,
}) => {
    const rows = await Order.aggregate([
        {
            $match: {
                ...match,
                createdAt: { $gte: from, $lt: to },
                [fieldId]: { $ne: null },
            },
        },
        {
            $group: {
                _id: `$${fieldId}`,
                name: { $first: `$${fieldName}` },
                ordersAssigned: { $sum: 1 },
                delivered: {
                    $sum: {
                        $cond: [
                            { $in: ["$status", REVENUE_STATUSES] },
                            1,
                            0,
                        ],
                    },
                },
                rejected: {
                    $sum: {
                        $cond: [{ $eq: ["$status", "rejected"] }, 1, 0],
                    },
                },
                revenue: {
                    $sum: {
                        $cond: [
                            { $in: ["$status", REVENUE_STATUSES] },
                            { $ifNull: ["$grandTotal", 0] },
                            0,
                        ],
                    },
                },
            },
        },
        { $sort: { ordersAssigned: -1 } },
    ]);

    return rows.map((r) => ({
        id: r._id,
        name: r.name || "",
        ordersAssigned: r.ordersAssigned || 0,
        delivered: r.delivered || 0,
        rejected: r.rejected || 0,
        revenue: Math.round((r.revenue || 0) * 100) / 100,
    }));
};

const loadStaffPool = async ({
    merchantId,
    branchId,
    allowedBranchIds = null,
    roleFilter,
    selfOnlyId = null,
}) => {
    const filter = {
        merchantId,
        isActive: true,
    };

    if (selfOnlyId) {
        filter._id = selfOnlyId;
    }

    let list = await Staff.find(filter)
        .select(
            "firstName lastName roleName profilePitcher email contactNumber countryCode accessAllBranches branchIds branchNames isActive"
        )
        .sort({ firstName: 1, lastName: 1 })
        .lean();

    if (!selfOnlyId) {
        list = list.filter((s) => roleFilter(s.roleName));
    }

    const scopeIds = branchId
        ? [String(branchId)]
        : Array.isArray(allowedBranchIds)
          ? allowedBranchIds.map(String)
          : null;

    if (scopeIds?.length) {
        list = list.filter((s) => {
            if (s.accessAllBranches === true) return true;
            return (s.branchIds || []).some((id) =>
                scopeIds.includes(String(id))
            );
        });
    }

    return list;
};

const attachAvailability = async ({
    merchantId,
    staffList,
    assignField,
    busyStatuses,
    branchMatch,
}) => {
    const ids = staffList.map((s) => s._id);
    if (!ids.length) return [];

    const busyAgg = await Order.aggregate([
        {
            $match: {
                merchantId,
                ...branchMatch,
                [assignField]: { $in: ids },
                status: { $in: busyStatuses },
            },
        },
        {
            $group: {
                _id: `$${assignField}`,
                activeOrdersCount: { $sum: 1 },
            },
        },
    ]);

    const busyMap = new Map(
        busyAgg.map((r) => [String(r._id), r.activeOrdersCount || 0])
    );

    return staffList.map((s) => {
        const activeOrdersCount = busyMap.get(String(s._id)) || 0;
        const isBusy = activeOrdersCount > 0;
        return {
            id: s._id,
            name: staffDisplayName(s),
            firstName: s.firstName || "",
            lastName: s.lastName || "",
            roleName: s.roleName || "",
            profilePitcher: s.profilePitcher || "",
            isBusy,
            availability: isBusy ? "busy" : "available",
            activeOrdersCount,
        };
    });
};

const mergeWorkload = (availabilityList, workloadRows) => {
    const map = new Map(
        (workloadRows || []).map((w) => [String(w.id), w])
    );

    return availabilityList.map((person) => {
        const w = map.get(String(person.id));
        return {
            ...person,
            today: {
                ordersAssigned: w?.ordersAssigned || 0,
                delivered: w?.delivered || 0,
                rejected: w?.rejected || 0,
                revenue: w?.revenue || 0,
            },
        };
    });
};

/**
 * Build permission-filtered overview payload.
 */
const buildRestaurantOverview = async ({
    merchantId,
    branchFilter = null,
    branchId = null,
    allowedBranchIds = null,
    ranges,
    permissions,
    actorStaffId = null,
    currency = "PKR",
}) => {
    const match = buildBranchMatch(
        {
            merchantId: new mongoose.Types.ObjectId(String(merchantId)),
        },
        branchFilter
            ? Object.fromEntries(
                  Object.entries(branchFilter).map(([k, v]) => {
                      if (k === "branchId" && v?.$in) {
                          return [
                              k,
                              {
                                  $in: v.$in.map(
                                      (id) =>
                                          new mongoose.Types.ObjectId(
                                              String(id)
                                          )
                                  ),
                              },
                          ];
                      }
                      if (k === "branchId") {
                          return [
                              k,
                              new mongoose.Types.ObjectId(String(v)),
                          ];
                      }
                      return [k, v];
                  })
              )
            : null
    );

    const branchMatchForBusy = {};
    if (match.branchId) branchMatchForBusy.branchId = match.branchId;

    const payload = {
        ranges: {
            timeZone: ranges.timeZone,
            now: ranges.now,
            today: {
                label: ranges.today.label,
                from: ranges.today.fromIso,
                to: ranges.today.toIso,
            },
            week: {
                label: ranges.week.label,
                from: ranges.week.fromIso,
                to: ranges.week.toIso,
            },
            month: {
                label: ranges.month.label,
                from: ranges.month.fromIso,
                to: ranges.month.toIso,
            },
        },
        permissions: {
            canViewOverview: permissions.canViewOverview,
            canViewOrders: permissions.canViewOrders,
            canViewIncome: permissions.canViewIncome,
            canViewKitchen: permissions.canViewKitchen,
            canViewDelivery: permissions.canViewDelivery,
        },
    };

    if (permissions.canViewOrders) {
        const [todayStats, weekStats, monthStats, timing] = await Promise.all([
            aggregatePeriodStats(
                match,
                ranges.today.from,
                ranges.today.to
            ),
            aggregatePeriodStats(match, ranges.week.from, ranges.week.to),
            aggregatePeriodStats(
                match,
                ranges.month.from,
                ranges.month.to
            ),
            aggregateTiming(match, ranges.today.from, ranges.today.to),
        ]);

        payload.orders = {
            today: todayStats.counts,
            week: weekStats.counts,
            month: monthStats.counts,
        };

        payload.timing = {
            today: timing,
        };

        if (permissions.canViewIncome) {
            payload.income = {
                currency,
                today: { ...todayStats.income, currency },
                week: { ...weekStats.income, currency },
                month: { ...monthStats.income, currency },
                note: "Revenue = sum of grandTotal for delivered + completed orders",
            };
        }
    } else if (permissions.canViewIncome) {
        // income without full order block — still compute income only
        const [todayStats, weekStats, monthStats] = await Promise.all([
            aggregatePeriodStats(
                match,
                ranges.today.from,
                ranges.today.to
            ),
            aggregatePeriodStats(match, ranges.week.from, ranges.week.to),
            aggregatePeriodStats(
                match,
                ranges.month.from,
                ranges.month.to
            ),
        ]);
        payload.income = {
            currency,
            today: { ...todayStats.income, currency },
            week: { ...weekStats.income, currency },
            month: { ...monthStats.income, currency },
        };
    }

    if (permissions.canViewKitchen) {
        const selfId = permissions.selfOnlyKitchen ? actorStaffId : null;

        const [chefs, todayChefWork, weekChefWork, monthChefWork] =
            await Promise.all([
                loadStaffPool({
                    merchantId,
                    branchId,
                    allowedBranchIds,
                    roleFilter: isChefRole,
                    selfOnlyId: selfId,
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.today.from,
                    to: ranges.today.to,
                    fieldId: "assignedChefId",
                    fieldName: "assignedChefName",
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.week.from,
                    to: ranges.week.to,
                    fieldId: "assignedChefId",
                    fieldName: "assignedChefName",
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.month.from,
                    to: ranges.month.to,
                    fieldId: "assignedChefId",
                    fieldName: "assignedChefName",
                }),
            ]);

        let filteredToday = todayChefWork;
        let filteredWeek = weekChefWork;
        let filteredMonth = monthChefWork;

        if (selfId) {
            const sid = String(selfId);
            filteredToday = todayChefWork.filter((w) => String(w.id) === sid);
            filteredWeek = weekChefWork.filter((w) => String(w.id) === sid);
            filteredMonth = monthChefWork.filter((w) => String(w.id) === sid);
        }

        const withAvail = await attachAvailability({
            merchantId: match.merchantId,
            staffList: chefs,
            assignField: "assignedChefId",
            busyStatuses: CHEF_BUSY,
            branchMatch: branchMatchForBusy,
        });

        const weekMap = new Map(
            filteredWeek.map((w) => [String(w.id), w])
        );
        const monthMap = new Map(
            filteredMonth.map((w) => [String(w.id), w])
        );

        const chefRows = mergeWorkload(withAvail, filteredToday).map(
            (row) => ({
                ...row,
                week: {
                    ordersAssigned:
                        weekMap.get(String(row.id))?.ordersAssigned || 0,
                    delivered: weekMap.get(String(row.id))?.delivered || 0,
                    rejected: weekMap.get(String(row.id))?.rejected || 0,
                    revenue: weekMap.get(String(row.id))?.revenue || 0,
                },
                month: {
                    ordersAssigned:
                        monthMap.get(String(row.id))?.ordersAssigned || 0,
                    delivered: monthMap.get(String(row.id))?.delivered || 0,
                    rejected: monthMap.get(String(row.id))?.rejected || 0,
                    revenue: monthMap.get(String(row.id))?.revenue || 0,
                },
            })
        );

        payload.kitchen = {
            totalChefs: chefRows.length,
            availableCount: chefRows.filter((c) => !c.isBusy).length,
            busyCount: chefRows.filter((c) => c.isBusy).length,
            chefs: chefRows,
            leaderboard: {
                today: filteredToday,
                week: filteredWeek,
                month: filteredMonth,
            },
        };
    }

    if (permissions.canViewDelivery) {
        const selfId = permissions.selfOnlyDelivery ? actorStaffId : null;

        const [riders, todayRiderWork, weekRiderWork, monthRiderWork] =
            await Promise.all([
                loadStaffPool({
                    merchantId,
                    branchId,
                    allowedBranchIds,
                    roleFilter: isRiderRole,
                    selfOnlyId: selfId,
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.today.from,
                    to: ranges.today.to,
                    fieldId: "assignedRiderId",
                    fieldName: "assignedRiderName",
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.week.from,
                    to: ranges.week.to,
                    fieldId: "assignedRiderId",
                    fieldName: "assignedRiderName",
                }),
                aggregateStaffWorkload({
                    match,
                    from: ranges.month.from,
                    to: ranges.month.to,
                    fieldId: "assignedRiderId",
                    fieldName: "assignedRiderName",
                }),
            ]);

        let filteredToday = todayRiderWork;
        let filteredWeek = weekRiderWork;
        let filteredMonth = monthRiderWork;

        if (selfId) {
            const sid = String(selfId);
            filteredToday = todayRiderWork.filter((w) => String(w.id) === sid);
            filteredWeek = weekRiderWork.filter((w) => String(w.id) === sid);
            filteredMonth = monthRiderWork.filter(
                (w) => String(w.id) === sid
            );
        }

        const withAvail = await attachAvailability({
            merchantId: match.merchantId,
            staffList: riders,
            assignField: "assignedRiderId",
            busyStatuses: RIDER_BUSY,
            branchMatch: branchMatchForBusy,
        });

        const weekMap = new Map(
            filteredWeek.map((w) => [String(w.id), w])
        );
        const monthMap = new Map(
            filteredMonth.map((w) => [String(w.id), w])
        );

        const riderRows = mergeWorkload(withAvail, filteredToday).map(
            (row) => ({
                ...row,
                week: {
                    ordersAssigned:
                        weekMap.get(String(row.id))?.ordersAssigned || 0,
                    delivered: weekMap.get(String(row.id))?.delivered || 0,
                    rejected: weekMap.get(String(row.id))?.rejected || 0,
                    revenue: weekMap.get(String(row.id))?.revenue || 0,
                },
                month: {
                    ordersAssigned:
                        monthMap.get(String(row.id))?.ordersAssigned || 0,
                    delivered: monthMap.get(String(row.id))?.delivered || 0,
                    rejected: monthMap.get(String(row.id))?.rejected || 0,
                    revenue: monthMap.get(String(row.id))?.revenue || 0,
                },
            })
        );

        payload.delivery = {
            totalRiders: riderRows.length,
            availableCount: riderRows.filter((r) => !r.isBusy).length,
            busyCount: riderRows.filter((r) => r.isBusy).length,
            riders: riderRows,
            leaderboard: {
                today: filteredToday,
                week: filteredWeek,
                month: filteredMonth,
            },
        };
    }

    // Compact “who did what today” for dashboard cards
    if (permissions.canViewKitchen || permissions.canViewDelivery) {
        payload.activityToday = {
            chefs: permissions.canViewKitchen
                ? (payload.kitchen?.leaderboard?.today || []).slice(0, 10)
                : undefined,
            riders: permissions.canViewDelivery
                ? (payload.delivery?.leaderboard?.today || []).slice(0, 10)
                : undefined,
        };
    }

    return payload;
};

export default buildRestaurantOverview;
