
import { Router } from "express";

import {
    getAllDistricts
} from "../controller/district-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";

const router = Router();

router.get(
    "/",
    authenticate,
    requireSystemAdmin,
    getAllDistricts
);

export default router;
