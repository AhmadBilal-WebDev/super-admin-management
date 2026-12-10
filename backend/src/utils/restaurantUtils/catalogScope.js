import Branch from "../../models/superadminModels/bussiness/branch.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "./findManageableStaff.js";
import { hasRestaurantSidebarPath } from "./hasSidebarButton.js";

const parseBoolean = (value, fallback = false) => {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }

    if (typeof value === "boolean") {
        return value;
    }

    const normalized = String(value).trim().toLowerCase();

    if (["true", "1", "yes", "on"].includes(normalized)) {
        return true;
    }

    if (["false", "0", "no", "off"].includes(normalized)) {
        return false;
    }

    return fallback;
};

const parseJsonField = (value, fallback = []) => {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }

    if (typeof value === "object") {
        return value;
    }

    try {
        return JSON.parse(value);
    } catch {
        throw new Error("Invalid JSON format in request body");
    }
};

const getCatalogActor = (req) => {
    if (req.accountType === "staff" && req.staff) {
        return {
            accountType: "staff",
            actorId: req.staff._id,
            account: {
                ...(typeof req.staff.toObject === "function"
                    ? req.staff.toObject()
                    : req.staff),
                accountType: "staff",
            },
            owner: req.owner,
        };
    }

    return {
        accountType: "owner",
        actorId: req.owner._id,
        account: req.owner,
        owner: req.owner,
    };
};

const assertCatalogPermission = (account, ...keys) => {
    if (!hasRestaurantSidebarPath(account, ...keys)) {
        return {
            error: {
                status: 403,
                message: "You are not allowed to manage this catalog section",
            },
        };
    }

    return {};
};

const normalizeBranchNameList = (value) => {
    if (value === undefined || value === null || value === "") return [];

    const list = Array.isArray(value)
        ? value
        : typeof value === "string" && value.includes(",")
          ? value.split(",")
          : [value];

    return [
        ...new Set(
            list
                .map((item) => String(item || "").trim())
                .filter(Boolean)
        ),
    ];
};

const getMerchantBranchNames = async (merchantId) => {
    const branches = await getMerchantBranches(merchantId);
    return branches.map((branch) => branch.name).filter(Boolean);
};

const formatCatalogBranchItem = (branch) => ({
    id: branch._id || branch.id,
    name: String(branch.name || "").trim(),
    slug: String(branch.slug || "").trim(),
    branchCode: String(branch.branchCode || "").trim(),
});

const getMerchantBranches = async (merchantId) => {
    const branches = await Branch.find({ merchantId })
        .select("_id name slug branchCode")
        .sort({ name: 1 });

    return branches.map(formatCatalogBranchItem);
};

const resolveBranchForMerchant = async (owner, { branchId, branchName } = {}) => {
    if (branchId) {
        const branch = await Branch.findOne({
            _id: branchId,
            merchantId: owner._id,
        });

        if (!branch) {
            return {
                error: {
                    status: 404,
                    message: "Branch not found for this restaurant",
                },
            };
        }

        return { branch };
    }

    const firstName = normalizeBranchNameList(branchName)[0];

    if (firstName) {
        const nameKey = firstName.toLowerCase();
        const branch = await Branch.findOne({
            merchantId: owner._id,
            $or: [
                { nameKey },
                { name: new RegExp(`^${firstName}$`, "i") },
                { branchCode: firstName.toUpperCase() },
            ],
        });

        if (!branch) {
            return {
                error: {
                    status: 404,
                    message: "Branch name not found for this restaurant",
                },
            };
        }

        return { branch };
    }

    return {
        error: {
            status: 400,
            message:
                "Branch id or branch name is required when showAllBranches is false",
        },
    };
};

// Prefer query/params, then body — domain/branch/showAllBranches via params
const pickScopeField = (req, key) => {
    if (req.query?.[key] !== undefined && req.query?.[key] !== "") {
        return req.query[key];
    }
    if (req.params?.[key] !== undefined && req.params?.[key] !== "") {
        return req.params[key];
    }
    if (req.body?.[key] !== undefined && req.body?.[key] !== "") {
        return req.body[key];
    }
    return undefined;
};

const resolveCatalogWriteScope = async (req) => {
    const { owner, account, accountType, actorId } = getCatalogActor(req);

    const domainCheck = assertOwnerDomain(
        owner,
        getFrontendDomainFromRequest(req)
    );

    if (domainCheck.error) {
        return domainCheck;
    }

    const showAllBranches = parseBoolean(
        pickScopeField(req, "showAllBranches"),
        false
    );

    if (showAllBranches) {
        const branches = await getMerchantBranches(owner._id);

        if (!branches.length) {
            return {
                error: {
                    status: 400,
                    message:
                        "No branches found for this restaurant. Add a branch first",
                },
            };
        }

        return {
            owner,
            account,
            accountType,
            actorId,
            showAllBranches: true,
            branch: null,
            branchId: null,
            // All-branches: no single branchId; full lists for UI
            branchIds: branches.map((b) => b.id),
            branchName: branches.map((b) => b.name).filter(Boolean),
            branches,
        };
    }

    const branchResult = await resolveBranchForMerchant(owner, {
        branchId: pickScopeField(req, "branchId"),
        branchName: pickScopeField(req, "branchName"),
    });

    if (branchResult.error) {
        return branchResult;
    }

    if (branchResult.branch.isActive === false) {
        return {
            error: {
                status: 400,
                message: "Cannot add catalog items to an inactive branch",
            },
        };
    }

    const singleBranch = formatCatalogBranchItem(branchResult.branch);

    return {
        owner,
        account,
        accountType,
        actorId,
        showAllBranches: false,
        branch: branchResult.branch,
        branchId: branchResult.branch._id,
        branchIds: [branchResult.branch._id],
        branchName: normalizeBranchNameList(branchResult.branch.name),
        branches: [singleBranch],
    };
};

const resolveCatalogListScope = async (req) => {
    const { owner, account, accountType, actorId } = getCatalogActor(req);

    const domainCheck = assertOwnerDomain(
        owner,
        getFrontendDomainFromRequest(req)
    );

    if (domainCheck.error) {
        return domainCheck;
    }

    const showAllOnlyRaw = pickScopeField(req, "showAllBranches");
    let showAllOnly = null;
    if (showAllOnlyRaw !== undefined && showAllOnlyRaw !== "") {
        showAllOnly = parseBoolean(showAllOnlyRaw, null);
    }

    const branchId = pickScopeField(req, "branchId");
    const branchName = pickScopeField(req, "branchName");

    // showAllBranches=true → all branches' categories (ignore branchId/name)
    if (showAllOnly === true) {
        return {
            owner,
            account,
            accountType,
            actorId,
            branch: null,
            showAllOnly: true,
        };
    }

    // showAllBranches=false → must pick one branch
    if (showAllOnly === false && !branchId && !branchName) {
        return {
            error: {
                status: 400,
                message:
                    "branchId or branchName is required when showAllBranches is false",
            },
        };
    }

    let branch = null;

    if (branchId || branchName) {
        const branchResult = await resolveBranchForMerchant(owner, {
            branchId,
            branchName,
        });

        if (branchResult.error) {
            return branchResult;
        }

        branch = branchResult.branch;
    }

    return {
        owner,
        account,
        accountType,
        actorId,
        branch,
        // null = no flag (all if no branch); false = specific branch mode
        showAllOnly,
    };
};

/**
 * Specific branch GET:
 * - category available if is branch array/id mein yeh branch ho
 * - ya showAllBranches:true (all-branches save)
 * Doosri branch-only categories nahi aati.
 *
 * @param {boolean} [opts.includeSharedAllBranches=true]
 */
const buildBranchVisibilityFilter = ({
    merchantId,
    branch,
    showAllOnly,
    includeSharedAllBranches = true,
}) => {
    const filter = { merchantId };

    // Query showAllBranches=true OR no branch → merchant ki saari categories
    if (showAllOnly === true || !branch) {
        return filter;
    }

    const branchName = String(branch.name || "").trim();
    const escapedName = branchName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const branchId = branch._id;

    // Is branch pe available: id match / name in array / branchIds / (optional) shared flag
    const availableOnThisBranch = [
        { branchId },
        { branchIds: branchId },
        ...(branchName
            ? [{ branchName: new RegExp(`^${escapedName}$`, "i") }]
            : []),
    ];

    if (includeSharedAllBranches === false) {
        filter.$or = availableOnThisBranch;
        return filter;
    }

    filter.$or = [
        { showAllBranches: true },
        ...availableOnThisBranch,
    ];
    return filter;
};

export {
    parseBoolean,
    parseJsonField,
    getCatalogActor,
    assertCatalogPermission,
    normalizeBranchNameList,
    getMerchantBranchNames,
    getMerchantBranches,
    formatCatalogBranchItem,
    resolveBranchForMerchant,
    resolveCatalogWriteScope,
    resolveCatalogListScope,
    buildBranchVisibilityFilter,
};
