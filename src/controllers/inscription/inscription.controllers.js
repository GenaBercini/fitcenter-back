import Activity from "../../models/Activity.js";
import Schedule from "../../models/Schedule.js";
import Inscription from "../../models/Inscription.js";
import User from "../../models/User.js";
import Routine from "../../models/Routine.js";
import Exercise from "../../models/Exercise.js";
import sequelize from "../../../config/database.js";
import { esDuenioOAdmin } from "../../middlewares/auth.js";

// Qué membresía hace falta para cada tipo de inscripción (las clases grupales son del plan Premium)
const MEMBRESIA_NECESARIA = {
  activity: ["Premium"],
  schedule: ["Basic", "Premium"],
  routine: ["Basic", "Premium"],
};

const tieneMembresia = (user, tipos) =>
  tipos.includes(user.membershipType) &&
  (!user.membershipEndDate || new Date(user.membershipEndDate) > new Date());

const inscriptionController = {
  createInscription: async (req, res) => {
    try {
      const { userId, activityId, scheduleId, routineId, type } = req.body;

      if (!userId) {
        return res
          .status(400)
          .json({ success: false, message: "User ID is required" });
      }

      // Solo te podés inscribir a vos mismo (el admin puede inscribir a cualquiera)
      if (!esDuenioOAdmin(req, userId)) {
        return res
          .status(403)
          .json({ success: false, message: "No podés inscribir a otro usuario" });
      }

      const user = await User.findByPk(userId);
      if (!user) {
        return res
          .status(404)
          .json({ success: false, message: "User not found" });
      }

      if (user.banned) {
        return res.status(403).json({
          success: false,
          message: "Tu cuenta está suspendida. Hablá con el gimnasio.",
        });
      }

      // Los clientes necesitan la membresía paga y vigente
      const necesarias = MEMBRESIA_NECESARIA[type];
      if (user.role === "client" && necesarias && !tieneMembresia(user, necesarias)) {
        return res.status(403).json({
          success: false,
          message:
            type === "activity"
              ? "Para anotarte a las clases necesitás la membresía Premium al día."
              : "Para anotarte necesitás una membresía paga (Basic o Premium) al día.",
        });
      }

      // Transacción con lock: evita que dos personas tomen el último cupo
      if (type === "activity") {
        const t = await sequelize.transaction();
        let activity, inscription;
        try {
          activity = await Activity.findByPk(activityId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!activity) {
            await t.rollback();
            return res
              .status(404)
              .json({ success: false, message: "Activity not found" });
          }

          if (activity.capacity <= 0) {
            await t.rollback();
            return res
              .status(400)
              .json({ success: false, message: "No available spots" });
          }

          const already = await Inscription.findOne({
            where: { userId, type: "activity" },
            transaction: t,
          });
          if (already) {
            await t.rollback();
            return res
              .status(400)
              .json({ success: false, message: "You already have an activity" });
          }

          inscription = await Inscription.create(
            { userId, activityId, type: "activity" },
            { transaction: t },
          );

          activity.capacity -= 1;
          await activity.save({ transaction: t });
          await t.commit();
        } catch (error) {
          await t.rollback();
          throw error;
        }

        return res.json({
          success: true,
          message: `Enrolled in ${activity.name}`,
          inscription,
        });
      }

      if (type === "schedule") {
        const t = await sequelize.transaction();
        let inscription;
        try {
          const schedule = await Schedule.findByPk(scheduleId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!schedule) {
            await t.rollback();
            return res
              .status(404)
              .json({ success: false, message: "Schedule not found" });
          }

          if (schedule.capacity <= 0) {
            await t.rollback();
            return res
              .status(400)
              .json({ success: false, message: "No available spots" });
          }

          // User can't have more than 3 schedules
          const userSchedules = await Inscription.findAll({
            where: { userId, type: "schedule" },
            include: { model: Schedule },
            transaction: t,
          });

          if (userSchedules.length >= 3) {
            await t.rollback();
            return res
              .status(400)
              .json({ success: false, message: "You already have 3 schedules" });
          }

          // User no puede tener más de un turno el mismo día
          const sameDay = userSchedules.find(
            (insc) => insc.Schedule?.day === schedule.day,
          );
          if (sameDay) {
            await t.rollback();
            return res.status(400).json({
              success: false,
              message: "You already have a schedule that day",
            });
          }

          inscription = await Inscription.create(
            { userId, scheduleId, type: "schedule" },
            { transaction: t },
          );

          schedule.capacity -= 1;
          await schedule.save({ transaction: t });
          await t.commit();
        } catch (error) {
          await t.rollback();
          throw error;
        }

        return res.json({
          success: true,
          message: "Schedule booked successfully",
          inscription,
        });
      }
      if (type === "routine") {
        const routine = await Routine.findByPk(req.body.routineId, {
          include: {
            model: User,
            as: "professor",
            attributes: ["first_name", "last_name"],
          },
        });
        if (!routine)
          return res
            .status(404)
            .json({ success: false, message: "Routine not found" });

        const alreadyRoutine = await Inscription.findOne({
          where: { userId, type: "routine" },
        });
        if (alreadyRoutine)
          return res.status(400).json({
            success: false,
            message: "You are already enrolled in a routine",
          });

        const inscription = await Inscription.create({
          userId,
          routineId: routine.id,
          type: "routine",
        });

        return res.json({
          success: true,
          message: `Routine ${routine.typeRoutine} enrolled successfully`,
          inscription,
        });
      }

      return res
        .status(400)
        .json({ success: false, message: "Invalid inscription type" });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, message: "Database error" });
    }
  },

  getInscriptionsByUser: async (req, res) => {
    try {
      const { userId } = req.params;
      const inscriptions = await Inscription.findAll({
        where: { userId },
        include: [
          Activity,
          Schedule,
          {
            model: Routine,
            include: [
              {
                model: Exercise,
                as: "exercises",
                attributes: ["id", "name", "typeEx"],
              },
              {
                model: User,
                as: "professor",
                attributes: ["first_name", "last_name"],
              },
            ],
          },
        ],
      });
      res.json({ data: inscriptions });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, message: "Database error" });
    }
  },

  deleteInscription: async (req, res) => {
    try {
      const { id } = req.params;
      const inscription = await Inscription.findByPk(id, {
        include: [Activity, Schedule],
      });

      if (!inscription)
        return res
          .status(404)
          .json({ success: false, message: "Inscription not found" });

      if (!esDuenioOAdmin(req, inscription.userId))
        return res
          .status(403)
          .json({ success: false, message: "Esa inscripción no es tuya" });

      // Devolver el cupo y borrar la inscripción, todo junto o nada
      await sequelize.transaction(async (t) => {
        if (inscription.type === "activity" && inscription.Activity) {
          await inscription.Activity.increment("capacity", { by: 1, transaction: t });
        }

        if (inscription.type === "schedule" && inscription.Schedule) {
          await inscription.Schedule.increment("capacity", { by: 1, transaction: t });
        }

        await inscription.destroy({ transaction: t });
      });
      res.json({ success: true, message: "Inscription removed successfully" });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, message: "Database error" });
    }
  },
};

export default inscriptionController;
