import { normalizeCnic, isValidCnic, formatCnicDisplay } from "./cnic.js";
import toBussinessSlug from "./toBussinessSlug.js";
import {
    normalizeCurrencyCode,
    CURRENCY_CODES,
} from "../../constants/superadminConstants/currencies.js";

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const isValidUrl = (url) => {
    try {
        const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
        return Boolean(parsed.hostname);
    } catch {
        return false;
    }
};

const normalizeDomainUrl = (url) => {
    const trimmed = String(url).trim();
    return trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
};

/** Accept D-M-Y / DD-MM-YYYY / ISO */
const parseDateOfBirth = (value) => {
    if (value === undefined || value === null || value === "") return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;

    const text = String(value).trim();
    if (/^d-m-y$/i.test(text)) return null;

    const dmy = text.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
    if (dmy) {
        const day = Number(dmy[1]);
        const month = Number(dmy[2]);
        const year = Number(dmy[3]);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (
            date.getUTCFullYear() === year &&
            date.getUTCMonth() === month - 1 &&
            date.getUTCDate() === day
        ) {
            return date;
        }
        return null;
    }

    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const parseAccountStatus = (value, fallback = true) => {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value;
    const text = String(value).trim().toLowerCase();
    if (["true", "1", "active", "enabled", "yes"].includes(text)) return true;
    if (["false", "0", "inactive", "disabled", "no"].includes(text)) {
        return false;
    }
    return fallback;
};

const pickFirst = (...values) => {
    for (const value of values) {
        if (value !== undefined && value !== null && value !== "") {
            return value;
        }
    }
    return undefined;
};

const parseMerchantRequestBody = (rawBody = {}) => {
    const raw = rawBody && typeof rawBody === "object" ? { ...rawBody } : {};

    let jsonPart = {};
    const jsonText = pickFirst(raw.data, raw.payload, raw.json);

    if (jsonText !== undefined) {
        if (typeof jsonText === "object" && jsonText !== null) {
            jsonPart = jsonText;
        } else {
            try {
                jsonPart = JSON.parse(String(jsonText));
            } catch {
                const error = new Error(
                    "Invalid JSON in data/payload field. Send valid JSON string"
                );
                error.status = 400;
                throw error;
            }
        }
    }

    delete raw.data;
    delete raw.payload;
    delete raw.json;

    return {
        ...jsonPart,
        ...raw,
    };
};

/**
 * Normalize create/update merchant body to internal fields.
 * Current keys + legacy aliases.
 */
const resolveMerchantBody = (body = {}) => {
    const restaurantName = pickFirst(body.restaurantName, body.name);
    const description = pickFirst(
        body.restaurantDescription,
        body.description
    );
    const ownerContactNumber = pickFirst(
        body.ownerContactNumber,
        body.ownerPhoneNumber,
        body.contactNumber
    );
    const headOfficeAddress = pickFirst(
        body.headOfficeAddress,
        body.completeAddress,
        body.headAddress,
        body.address
    );
    const headOfficeCityName = pickFirst(body.headOfficeCityName, body.city);
    const headOfficeDistrict = pickFirst(
        body.headOfficeDistrict,
        body.district
    );
    const headOfficeMail = pickFirst(
        body.headOfficeMail,
        body.restaurantBusinessEmail,
        body.businessEmail
    );
    const headOfficeContactNumber = pickFirst(
        body.headOfficeContactNumber,
        body.restaurantContactNumber,
        body.businessContactNumber,
        body.secondaryContactNumber
    );
    const accountStatus = pickFirst(body.accountStatus, body.isActive);

    return {
        restaurantName,
        description,
        ownerFirstName: body.ownerFirstName,
        ownerLastName: body.ownerLastName,
        ownerEmail: body.ownerEmail,
        ownerCnic: body.ownerCnic,
        ownerContactNumber,
        ownerPhoneNumber: ownerContactNumber,
        ownerCountryCode: pickFirst(body.countryCode, body.ownerCountryCode),
        dateOfBirth: body.dateOfBirth,
        gender: body.gender,
        businessType: body.businessType,
        businessRegistrationNumber: pickFirst(
            body.businessRegistrationNumber,
            body.registrationNumber
        ),
        ntnNumber: pickFirst(body.ntnNumber, body.ntn),
        headOfficeMail,
        restaurantBusinessEmail: headOfficeMail,
        headOfficeContactNumber,
        restaurantContactNumber: headOfficeContactNumber,
        country: body.country,
        province: body.province,
        headOfficeCityName,
        city: headOfficeCityName,
        headOfficeDistrict,
        district: headOfficeDistrict,
        headOfficeAddress,
        completeAddress: headOfficeAddress,
        postalCode: body.postalCode,
        frontendDomainUrl: body.frontendDomainUrl,
        currency: body.currency,
        accountStatus,
        longitude: pickFirst(body.longitude, body.long, body.lng),
        latitude: pickFirst(body.latitude, body.lat),
    };
};

export {
    isValidEmail,
    isValidUrl,
    normalizeDomainUrl,
    parseDateOfBirth,
    parseAccountStatus,
    parseMerchantRequestBody,
    resolveMerchantBody,
    normalizeCnic,
    isValidCnic,
    formatCnicDisplay,
    toBussinessSlug,
    normalizeCurrencyCode,
    CURRENCY_CODES,
};
