
import { Router } from "express";

import {
    getDistricts
} from "../controller/district-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";

const router = Router();

router.get(
    "/",
    authenticate,
    requireSystemAdmin,
    getDistricts
);

export default router;
