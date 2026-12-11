const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const pickFirst = (...values) => {
    for (const value of values) {
        if (value !== undefined && value !== null && value !== "") {
            return value;
        }
    }
    return undefined;
};

/**
 * Normalize branch create/update body.
 * Current keys + legacy aliases.
 */
const resolveBranchBody = (body = {}) => {
    const branchCityName = pickFirst(body.branchCityName, body.name);
    const branchContactNumber = pickFirst(
        body.branchContactNumber,
        body.contactNumber
    );
    const branchEmail = pickFirst(body.branchEmail, body.email);
    const branchUsedOtpEmail = pickFirst(
        body.branchUsedOtpEmail,
        body.otpEmail
    );

    return {
        branchCityName,
        name: branchCityName,
        branchCode: body.branchCode,
        address: body.address,
        country: body.country,
        province: body.province,
        city: body.city,
        district: body.district,
        postalCode: body.postalCode,
        countryCode: body.countryCode,
        branchContactNumber,
        contactNumber: branchContactNumber,
        branchEmail,
        email: branchEmail,
        branchUsedOtpEmail,
        otpEmail: branchUsedOtpEmail,
        managerName: body.managerName,
        managerContact: body.managerContact,
        openingTime: body.openingTime,
        closingTime: body.closingTime,
        latitude: body.latitude,
        longitude: body.longitude,
        isActive: body.isActive,
    };
};

export { isValidEmail, resolveBranchBody, pickFirst };
