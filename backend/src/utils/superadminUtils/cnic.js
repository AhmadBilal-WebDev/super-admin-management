const normalizeCnic = (cnic) => String(cnic || "").replace(/\D/g, "");

const isValidCnic = (cnic) => /^\d{13}$/.test(normalizeCnic(cnic));

/** Store/compare as digits; display with dashes: 35202-1234567-1 */
const formatCnicDisplay = (cnic) => {
    const digits = normalizeCnic(cnic);
    if (digits.length !== 13) return String(cnic || "").trim();
    return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
};

export { normalizeCnic, isValidCnic, formatCnicDisplay };
