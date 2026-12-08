// routes/inscription.routes.js
import { Router } from "express";
import inscriptionController from "../controllers/inscription/inscription.controllers.js";
import { requireAuth, requireSelfOrAdmin } from "../middlewares/auth.js";

const router = Router();

router.post("/", requireAuth, inscriptionController.createInscription);
router.get("/:userId", requireAuth, requireSelfOrAdmin(), inscriptionController.getInscriptionsByUser);
router.delete("/:id", requireAuth, inscriptionController.deleteInscription);

export default router;
