import { Router } from "express";
import exercisesControllers from "../controllers/exercise/exercise.controllers.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

const staff = [requireAuth, requireRole("admin", "professor")];

const router = Router();

router.get("/", requireAuth, exercisesControllers.getAllExercises);
router.get("/:id", requireAuth, exercisesControllers.getExerciseByid);
router.put("/:id", staff, exercisesControllers.updateExercise);
router.delete("/:id", staff, exercisesControllers.deleteExercise);
router.post("/", staff, exercisesControllers.createExercise);
router.patch("/:id", staff, exercisesControllers.statusExercise);

export default router;
