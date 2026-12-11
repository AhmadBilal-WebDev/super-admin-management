import bcrypt from "bcryptjs";
import sendOtpEmail from "../../../utils/superadminUtils/sendOtpEmail.js";
import LoginSuperAdmin from "../../../models/superadminModels/auth/login.js";
import {
    INVITE_OTP_EXPIRY_MS,
    INVITE_OTP_VALIDITY_TEXT,
} from "../../../constants/superadminConstants/otpExpiry.js";

const resendInviteOtp = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email || !String(email).trim()) {
            return res.status(400).json({
                success: false,
                message: "Email is required",
            });
        }

        const roleUser = await LoginSuperAdmin.findOne({
            email: String(email).toLowerCase().trim(),
            accountType: "role",
        });

        if (!roleUser) {
            return res.status(404).json({
                success: false,
                message: "No invite found with this email",
            });
        }

        if (roleUser.isActive === false) {
            return res.status(403).json({
                success: false,
                message: "Account is blocked. Contact Super Admin",
            });
        }

        if (roleUser.isEmailVerified) {
            return res.status(400).json({
                success: false,
                message: "Email is already verified. Set password or login",
            });
        }

        if (roleUser.isPasswordSet) {
            return res.status(400).json({
                success: false,
                message: "This role has already completed setup. Please login",
            });
        }

        const otp = String(Math.floor(100000 + Math.random() * 900000));
        const hashedOtp = await bcrypt.hash(otp, 10);

        roleUser.otp = hashedOtp;
        roleUser.otpExpiresAt = new Date(Date.now() + INVITE_OTP_EXPIRY_MS);
        await roleUser.save();

        await sendOtpEmail({
            to: roleUser.email,
            otp,
            name: roleUser.firstName,
            subject: "Super Admin Management - New Verification OTP",
            subtitle: "Email Verification OTP Resent",
            message: `Your Super Admin invitation OTP has been resent. Use this 6-digit code to verify your email in the app. After verification set your new password and login. This code is valid for <strong>${INVITE_OTP_VALIDITY_TEXT}</strong>.`,
        });

        return res.status(200).json({
            success: true,
            message: "New OTP sent to your email",
            nextStep: "otp",
            email: roleUser.email,
            otpExpiresAt: roleUser.otpExpiresAt,
        });
    } catch (error) {
        console.error("Resend invite OTP error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to resend OTP",
        });
    }
};

export default resendInviteOtp;
