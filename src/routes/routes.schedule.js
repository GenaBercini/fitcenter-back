import { Router } from "express";
import scheduleController from "../controllers/schedule/schedule.controllers.js";
import { requireAuth, soloAdmin } from "../middlewares/auth.js";

const router = Router();

// GET all schedules (pide sesión: no se muestran a visitantes)
router.get("/", requireAuth, scheduleController.getAllSchedules);

// GET schedule by ID
router.get("/:id", requireAuth, scheduleController.getScheduleById);

// POST new schedule
router.post("/", soloAdmin, scheduleController.createSchedule);

// PUT update schedule
router.put("/:id", soloAdmin, scheduleController.updateSchedule);
router.patch("/:id", soloAdmin, scheduleController.statusSchedule);

// DELETE schedule
router.delete("/:id", soloAdmin, scheduleController.deleteSchedule);

export default router;
