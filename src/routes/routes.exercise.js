import { Router } from "express";
import exercisesControllers from "../controllers/exercise/exercise.controllers.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

// Los ejercicios los manejan el admin y los profesores
const staff = [requireAuth, requireRole("admin", "professor")];

const router = Router();

router.get("/", exercisesControllers.getAllExercises);
router.get("/:id", exercisesControllers.getExerciseByid);
router.put("/:id", staff, exercisesControllers.updateExercise);
router.delete("/:id", staff, exercisesControllers.deleteExercise);
router.post("/", staff, exercisesControllers.createExercise);
router.patch("/:id", staff, exercisesControllers.statusExercise);

export default router;
