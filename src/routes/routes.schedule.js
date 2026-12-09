import { Router } from "express";
import scheduleController from "../controllers/schedule/schedule.controllers.js";
import { requireAuth, soloAdmin } from "../middlewares/auth.js";

const router = Router();

// Ver los turnos pide sesión
router.get("/", requireAuth, scheduleController.getAllSchedules);

router.get("/:id", requireAuth, scheduleController.getScheduleById);

router.post("/", soloAdmin, scheduleController.createSchedule);

router.put("/:id", soloAdmin, scheduleController.updateSchedule);
router.patch("/:id", soloAdmin, scheduleController.statusSchedule);

router.delete("/:id", soloAdmin, scheduleController.deleteSchedule);

export default router;
