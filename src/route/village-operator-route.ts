import {Router} from "express";
import {authenticate} from "../middleware/authenticate";
import {authorizeRole} from "../middleware/authorize-role";
import {validate} from "../middleware/validate";
import {VillageOperatorController} from "../controller/village-operator-controller";

const router = Router();

router.get("/dashboard", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR_DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    VillageOperatorController.getDashboard
);

router.get("/account", authenticate,
    authorizeRole(["OPERATOR_DESA", "OPERATOR_DESA"], "Akses ditolak. Halaman ini khusus untuk Operator Desa"),
    VillageOperatorController.getAccount
);

export default router;