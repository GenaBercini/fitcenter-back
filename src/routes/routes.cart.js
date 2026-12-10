import { Router } from "express";
import cartController from "../controllers/cart/cart.controllers.js";
import { requireAuth, requireSelfOrAdmin } from "../middlewares/auth.js";

const router = Router();

router.get("/bestsellers", cartController.getBestSeller);
router.get("/all/:userId", requireAuth, requireSelfOrAdmin(), cartController.getAllCarts);
router.get("/:userId", requireAuth, requireSelfOrAdmin(), cartController.getOrCreateActiveCart);
router.post("/add/:idCart", requireAuth, cartController.addToCart);
router.delete("/remove/:idCart", requireAuth, cartController.removeFromCart);
router.post("/checkout/cancel", requireAuth, cartController.cancelCheckout);
router.post("/checkout/confirm", requireAuth, cartController.confirmCheckout);
router.post("/checkout/:userId", requireAuth, requireSelfOrAdmin(), cartController.createCheckoutCart);

export default router;