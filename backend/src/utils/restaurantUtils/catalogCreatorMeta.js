import Staff from "../../models/restaurantModels/staff.js";
import Merchant from "../../models/superadminModels/bussiness/merchant.js";

const buildCatalogCreatorMeta = ({ accountType, account, owner, actorId }) => {
    if (accountType === "staff") {
        const name =
            `${account?.firstName || ""} ${account?.lastName || ""}`.trim() ||
            account?.email ||
            "Staff";

        return {
            createdBy: actorId || account?._id || null,
            createdByType: "staff",
            createdByName: name,
            createdByRole: account?.roleName || "Staff",
            createdByStaffType: account?.staffType || "staff",
        };
    }

    const ownerName =
        `${owner?.ownerFirstName || ""} ${owner?.ownerLastName || ""}`.trim() ||
        owner?.name ||
        "Owner";

    return {
        createdBy: actorId || owner?._id || null,
        createdByType: "owner",
        createdByName: ownerName,
        createdByRole: "Owner",
        createdByStaffType: "",
    };
};

const formatStaffCreatorProfile = (staff) => {
    if (!staff) return null;
    return {
        id: staff._id,
        accountType: "staff",
        name:
            `${staff.firstName || ""} ${staff.lastName || ""}`.trim() ||
            staff.email ||
            "",
        firstName: staff.firstName || "",
        lastName: staff.lastName || "",
        fatherName: staff.fatherName || "",
        email: staff.email || "",
        roleName: staff.roleName || "",
        staffType: staff.staffType || "staff",
        profilePitcher: staff.profilePitcher || "",
        gender: staff.gender || "",
        countryCode: staff.countryCode || "",
        contactNumber: staff.contactNumber || "",
        address: staff.address || "",
        country: staff.country || "",
        province: staff.province || "",
        district: staff.district || "",
        city: staff.city || "",
        cnic: staff.cnic || "",
        dateOfBirth: staff.dateOfBirth || null,
        isActive: staff.isActive !== false,
    };
};

const formatOwnerCreatorProfile = (merchant) => {
    if (!merchant) return null;
    return {
        id: merchant._id,
        accountType: "owner",
        name:
            `${merchant.ownerFirstName || ""} ${merchant.ownerLastName || ""}`.trim() ||
            merchant.name ||
            "",
        firstName: merchant.ownerFirstName || "",
        lastName: merchant.ownerLastName || "",
        fatherName: "",
        email: merchant.ownerEmail || "",
        roleName: "Owner",
        staffType: "",
        profilePitcher: merchant.profilePitcher || "",
        gender: merchant.gender || "",
        countryCode: merchant.countryCode || "",
        contactNumber: merchant.contactNumber || "",
        address: merchant.headAddress || "",
        country: merchant.country || "",
        province: merchant.province || "",
        district: merchant.district || "",
        city: merchant.city || "",
        cnic: merchant.ownerCnic || "",
        dateOfBirth: merchant.dateOfBirth || null,
        isActive: merchant.isActive !== false,
    };
};

/**
 * Batch-load creator profiles for catalog docs (categories/products).
 * Returns Map<createdById, profile>
 */
const loadCatalogCreatorProfiles = async (docs = []) => {
    const map = new Map();
    if (!Array.isArray(docs) || !docs.length) return map;

    const staffIds = [];
    const ownerIds = [];

    for (const doc of docs) {
        const id = doc?.createdBy;
        if (!id) continue;
        const type = doc.createdByType || "owner";
        if (type === "staff") staffIds.push(id);
        else ownerIds.push(id);
    }

    const uniqueStaff = [...new Set(staffIds.map(String))];
    const uniqueOwners = [...new Set(ownerIds.map(String))];

    if (uniqueStaff.length) {
        const staffList = await Staff.find({ _id: { $in: uniqueStaff } })
            .select(
                "firstName lastName fatherName email roleName staffType profilePitcher gender countryCode contactNumber address country province district city cnic dateOfBirth isActive"
            )
            .lean();

        for (const staff of staffList) {
            map.set(String(staff._id), formatStaffCreatorProfile(staff));
        }
    }

    if (uniqueOwners.length) {
        const owners = await Merchant.find({ _id: { $in: uniqueOwners } })
            .select(
                "name ownerFirstName ownerLastName ownerEmail ownerCnic profilePitcher gender countryCode contactNumber headAddress country province district city dateOfBirth isActive"
            )
            .lean();

        for (const owner of owners) {
            map.set(String(owner._id), formatOwnerCreatorProfile(owner));
        }
    }

    return map;
};

const formatCreatedByDetails = (doc = {}, creatorProfile = null) => {
    const profile =
        creatorProfile ||
        (doc.createdBy
            ? {
                  id: doc.createdBy,
                  accountType: doc.createdByType || "owner",
                  name: doc.createdByName || "",
                  firstName: "",
                  lastName: "",
                  fatherName: "",
                  email: "",
                  roleName:
                      doc.createdByRole ||
                      (doc.createdByType === "staff" ? "Staff" : "Owner"),
                  staffType: doc.createdByStaffType || "",
                  profilePitcher: "",
                  gender: "",
                  countryCode: "",
                  contactNumber: "",
                  address: "",
                  country: "",
                  province: "",
                  district: "",
                  city: "",
                  cnic: "",
                  dateOfBirth: null,
                  isActive: true,
              }
            : null);

    return {
        createdBy: doc.createdBy || null,
        createdByType: doc.createdByType || "owner",
        createdByName:
            profile?.name ||
            doc.createdByName ||
            "",
        createdByRole:
            profile?.roleName ||
            doc.createdByRole ||
            (doc.createdByType === "staff" ? "Staff" : "Owner"),
        createdByStaffType:
            profile?.staffType || doc.createdByStaffType || "",
        // Full poster profile for UI
        createdByProfile: profile,
    };
};

export {
    buildCatalogCreatorMeta,
    formatCreatedByDetails,
    formatStaffCreatorProfile,
    formatOwnerCreatorProfile,
    loadCatalogCreatorProfiles,
};
export default buildCatalogCreatorMeta;
