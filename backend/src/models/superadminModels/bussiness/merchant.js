import mongoose from "mongoose";

const merchantSchema = new mongoose.Schema(
    {
        bussinessId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "bussiness",
            required: true,
            index: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },
        nameKey: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },
        slug: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },
        ownerFirstName: {
            type: String,
            required: true,
            trim: true,
        },
        ownerLastName: {
            type: String,
            required: true,
            trim: true,
        },
        ownerEmail: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },
        ownerCnic: {
            type: String,
            required: true,
            trim: true,
        },
        profilePitcher: {
            type: String,
            default: "",
        },
        restaurantLogo: {
            type: String,
            default: "",
            trim: true,
        },
        description: {
            type: String,
            default: "",
            trim: true,
            maxlength: 500,
        },
        frontendDomainUrl: {
            type: String,
            required: true,
            trim: true,
        },
        gender: {
            type: String,
            enum: ["male", "female"],
            required: true,
            set: (value) => String(value).toLowerCase(),
        },
        dateOfBirth: {
            type: Date,
            default: null,
        },
        countryCode: {
            type: String,
            required: true,
            trim: true,
        },
        // Owner phone
        contactNumber: {
            type: String,
            required: true,
            trim: true,
        },
        secondaryContactNumber: {
            type: String,
            default: "",
            trim: true,
        },
        restaurantBusinessEmail: {
            type: String,
            default: "",
            lowercase: true,
            trim: true,
        },
        restaurantContactNumber: {
            type: String,
            default: "",
            trim: true,
        },
        businessRegistrationNumber: {
            type: String,
            default: "",
            trim: true,
        },
        ntnNumber: {
            type: String,
            default: "",
            trim: true,
        },
        // Complete address
        headAddress: {
            type: String,
            required: true,
            trim: true,
        },
        country: {
            type: String,
            required: true,
            trim: true,
        },
        province: {
            type: String,
            required: true,
            trim: true,
        },
        city: {
            type: String,
            required: true,
            trim: true,
        },
        district: {
            type: String,
            required: true,
            trim: true,
        },
        postalCode: {
            type: String,
            default: "",
            trim: true,
        },
        businessType: {
            type: String,
            required: true,
            trim: true,
        },
        currency: {
            type: String,
            required: true,
            uppercase: true,
            trim: true,
            default: "PKR",
        },
        longitude: {
            type: Number,
            default: null,
        },
        latitude: {
            type: Number,
            default: null,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        otp: {
            type: String,
            default: "",
        },
        otpExpiresAt: {
            type: Date,
            default: null,
        },
        isOwnerEmailVerified: {
            type: Boolean,
            default: false,
        },
        password: {
            type: String,
            default: "",
            select: false,
        },
        isPasswordSet: {
            type: Boolean,
            default: false,
        },
        passwordResetAllowedUntil: {
            type: Date,
            default: null,
        },
        tokenVersion: {
            type: Number,
            default: 0,
        },
        allowedSidebar: {
            type: [mongoose.Schema.Types.Mixed],
            default: [],
        },
        theme: {
            type: String,
            enum: ["light", "dark"],
            default: "light",
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "superadmin",
            default: null,
        },
    },
    { timestamps: true }
);

merchantSchema.index({ bussinessId: 1, nameKey: 1 }, { unique: true });
merchantSchema.index({ bussinessId: 1, slug: 1 }, { unique: true });
merchantSchema.index({ ownerEmail: 1 }, { unique: true });
merchantSchema.index({ ownerCnic: 1 }, { unique: true });
merchantSchema.index({ frontendDomainUrl: 1 }, { unique: true });

const Merchant = mongoose.model("merchant", merchantSchema);
export default Merchant;
