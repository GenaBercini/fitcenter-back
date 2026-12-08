import { Router } from "express";
import categoriesControllers from "../controllers/categories/categories.controllers.js";
import upload from "../middlewares/upload.js";
import { soloAdmin } from "../middlewares/auth.js";
const router = Router();

router.get('/', categoriesControllers.getAllCategories);
router.get('/:id', categoriesControllers.getCategoryById);
router.put('/:id', soloAdmin, upload.single("image"), categoriesControllers.updateCategory);
router.post('/', soloAdmin, upload.single("image"), categoriesControllers.createCategory);
router.patch('/:id', soloAdmin, categoriesControllers.statusCategory);

export default router;