
import { Router } from "express";

import * as districtController from "../controller/district-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";

const router = Router();

// GET ALL DISTRICTS
router.get(
    "/",
    authenticate,
    requireSystemAdmin,
    districtController.getAllDistricts
);

// GET DISTRICT BY ID
router.get(
    "/:id",
    authenticate,
    requireSystemAdmin,
    districtController.getDistrictById
);

// CREATE DISTRICT
router.post(
    "/",
    authenticate,
    requireSystemAdmin,
    districtController.createDistrict
);

// UPDATE DISTRICT
router.put(
    "/:id",
    authenticate,
    requireSystemAdmin,
    districtController.updateDistrict
);

// DELETE DISTRICT
router.delete(
    "/:id",
    authenticate,
    requireSystemAdmin,
    districtController.deleteDistrict
);

export default router;
