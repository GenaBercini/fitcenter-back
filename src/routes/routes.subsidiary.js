import { Router } from "express";
import controller from "../controllers/subsidiary/subsidiary.controllers.js";
import { soloAdmin } from "../middlewares/auth.js";
const router = Router();

router.get("/", controller.getAllSubsidiary);
router.get("/:id", controller.getSubsidiaryById);
router.post("/", soloAdmin, controller.createSubsidiary);
router.put("/:id", soloAdmin, controller.updateSubsidiary);
router.delete("/:id", soloAdmin, controller.deleteSubsidiary);

export default router;
