import {Router} from "express";
import {AuthController} from "../controller/auth-controller";
import {validate} from "../middleware/validate";
import {authenticate} from "../middleware/authenticate";
import {registerSchema, loginSchema, verifyOtpSchema, forgotPasswordSchema,
        verifyResetOtpSchema, resetPasswordSchema, operatorLoginSchema} from "../validation/auth-validation";

const router = Router();

router.post("/register", validate(registerSchema), AuthController.register);
router.post("/login", validate(loginSchema), AuthController.login);
router.post("/verify-otp", authenticate, validate(verifyOtpSchema), AuthController.verifyOtp);
router.post("/resend-otp", authenticate, AuthController.resendOtp);
router.post("/forgot-password", validate(forgotPasswordSchema), AuthController.forgotPassword);
router.post("/verify-reset-otp", validate(verifyResetOtpSchema), AuthController.verifyResetOtp);
router.post("/reset-password", validate(resetPasswordSchema), AuthController.resetPassword);
router.post("/operator/login", validate(operatorLoginSchema), AuthController.operatorLogin);

export default router;