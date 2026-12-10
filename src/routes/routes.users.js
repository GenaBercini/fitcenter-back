import { Router } from "express";
import usersController from "../controllers/users/users.controller.js";
import { requireAuth, requireSelfOrAdmin, soloAdmin } from "../middlewares/auth.js";
const router = Router();

router.get("/", soloAdmin, usersController.getAllUsers);
router.get("/role/:role", soloAdmin, usersController.getUsersByRole);
router.post("/register", usersController.createUser);
router.post("/register/resend", usersController.resendConfirmation);
router.post("/login", usersController.loginUser);
router.post("/logout", usersController.logoutUser);
router.get("/session", usersController.sessionUser);
router.get("/auth/google",  usersController.googleLogin);
router.get("/membership/prices", usersController.membershipPrices);
router.post("/membership/confirm", requireAuth, usersController.confirmMembership);
router.put("/payMembership/:userId", requireAuth, requireSelfOrAdmin(), usersController.createCheckoutMembership);
router.post("/auth/google/save", usersController.googleSave);
router.get("/:id", requireAuth, requireSelfOrAdmin("id"), usersController.getUserById);
router.patch("/:id/approve", soloAdmin, usersController.approveUser);
router.patch("/:id", soloAdmin, usersController.statusUser);
router.post("/:id/membership/cancel", requireAuth, requireSelfOrAdmin("id"), usersController.cancelMembership);
router.post("/:id/membership/resume", requireAuth, requireSelfOrAdmin("id"), usersController.resumeMembership);
router.put("/:id", requireAuth, requireSelfOrAdmin("id"), usersController.updateUser);
router.delete("/:id", soloAdmin, usersController.deleteUser);

export default router;