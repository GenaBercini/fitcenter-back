import { Router } from "express";
import routinesController from "../controllers/routines/routines.controllers.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

const staff = [requireAuth, requireRole("admin", "professor")];
const router = Router();

router.get("/", requireAuth, routinesController.getAllRoutines);
router.get("/:id", requireAuth, routinesController.getRoutineById);
router.post("/", staff, routinesController.createRoutine);
router.delete("/:id", staff, routinesController.deleteRoutine);
router.put("/:id", staff, routinesController.updateRoutine);
router.patch("/:id", staff, routinesController.statusRoutine);

export default router;
