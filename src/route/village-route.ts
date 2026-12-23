
import { Router } from "express";

import {
    getVillages,
    getVillageDetail,
    postVillage,
    putVillage,
    removeVillage
} from "../controller/village-controller";

import { authenticate } from "../middleware/authenticate";
import { requireSystemAdmin } from "../middleware/authorize";

const router = Router();

router.use(authenticate);
router.use(requireSystemAdmin);

router.get("/", getVillages);
router.get("/:id", getVillageDetail);
router.post("/", postVillage);
router.put("/:id", putVillage);
router.delete("/:id", removeVillage);

export default router;
