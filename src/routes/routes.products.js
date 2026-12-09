import { Router } from "express";
import productsController from "../controllers/products/products.controllers.js";
import upload from "../middlewares/upload.js";
import { soloAdmin } from "../middlewares/auth.js";
const router = Router();

router.get("/", productsController.getAllProducts);
router.get("/:id", productsController.getProductById);
router.put("/:id", soloAdmin, upload.single("image"), productsController.updateProduct);
router.post("/", soloAdmin, upload.single("image"), productsController.createProduct);
router.patch("/:id", soloAdmin, productsController.statusProduct);

export default router;