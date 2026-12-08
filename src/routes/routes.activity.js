import { Router } from "express";
import activityController from "../controllers/activity/activity.controllers.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

// Las clases las manejan el admin y los instructores
const staff = [requireAuth, requireRole("admin", "instructor")];

const router = Router();

// Ver las clases también pide sesión (no se muestran a visitantes)
router.get("/", requireAuth, activityController.getAllActivities);
router.get("/:id", requireAuth, activityController.getActivityById);
router.post("/", staff, activityController.createActivity);
router.delete("/:id", staff, activityController.deleteActivity);
router.put("/:id", staff, activityController.updateActivity);
router.patch("/:id", staff, activityController.statusActivity);

export default router;
