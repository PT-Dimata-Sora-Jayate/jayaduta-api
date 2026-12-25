
import { Router } from "express";

import {
    createAdminOperatorController,
    getAdminAccountController,
    getAdminDashboardController,
    getAdminOperatorDetailController,
    getAdminOperatorsController,
    getAdminUsersController,
    updateAdminAccountController,
    updateAdminOperatorController,
    updateNotificationPreferenceController,
} from "../controller/admin-dashboard-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";
import { uploadPhotoMiddleware } from "../middleware/upload";

const router = Router();

// ==========================================
// ADMIN DASHBOARD
// ==========================================

router.get(
    "/dashboard",
    authenticate,
    requireSystemAdmin,
    getAdminDashboardController
);

// ==========================================
// GET ADMIN ACCOUNT
// ==========================================

router.get(
    "/account",
    authenticate,
    requireSystemAdmin,
    getAdminAccountController
);

// ==========================================
// UPDATE NOTIFICATION PREFERENCES
// ==========================================

router.put(
    "/account/notification-preferences",
    authenticate,
    requireSystemAdmin,
    updateNotificationPreferenceController
);

// ==========================================
// UPDATE ADMIN ACCOUNT
// ==========================================

router.put(
    "/account",
    authenticate,
    requireSystemAdmin,
    uploadPhotoMiddleware.single("avatar"),
    updateAdminAccountController
);

router.get(
    "/users",
    authenticate,
    requireSystemAdmin,
    getAdminUsersController
);

router.get(
    "/operators",
    authenticate,
    requireSystemAdmin,
    getAdminOperatorsController
);


router.post(
    "/operators",
    authenticate,
    requireSystemAdmin,
    createAdminOperatorController
);

router.get(
    "/operators/:id",
    authenticate,
    requireSystemAdmin,
    getAdminOperatorDetailController
);

router.put(
    "/operators/:userId",
    authenticate,
    requireSystemAdmin,
    updateAdminOperatorController
);



export default router;
