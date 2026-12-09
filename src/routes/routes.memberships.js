import { Router } from "express";
const router = Router();
import membershipsController from "../controllers/memberships/memberships.controller.js";
import { soloAdmin } from "../middlewares/auth.js";

router.get('/', membershipsController.getAllMemberships);
router.get('/:id', membershipsController.getMembershipById);
router.put('/:id', soloAdmin, membershipsController.updateMembership);
router.patch('/:id', soloAdmin, membershipsController.statusMembership);
router.post('/', soloAdmin, membershipsController.createMembership);
router.delete('/:id', soloAdmin, membershipsController.deleteMembership);

export default router;