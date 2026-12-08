import { Router } from "express";
import routinesController from "../controllers/routines/routines.controllers.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

// Las rutinas las manejan el admin y los profesores
const staff = [requireAuth, requireRole("admin", "professor")];
const router = Router();

router.get("/", routinesController.getAllRoutines);
router.get("/:id", routinesController.getRoutineById);
router.post("/", staff, routinesController.createRoutine);
router.delete("/:id", staff, routinesController.deleteRoutine);
router.put("/:id", staff, routinesController.updateRoutine);
router.patch("/:id", staff, routinesController.statusRoutine);

export default router;
