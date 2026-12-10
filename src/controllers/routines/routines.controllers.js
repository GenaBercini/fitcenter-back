import Exercise from "../../models/Exercise.js";
import Routine from "../../models/Routine.js";
import User from "../../models/User.js";

const esAdmin = (req) => req.user?.role === "admin";
const esAjena = (req, professorId) => !esAdmin(req) && String(professorId) !== String(req.user?.id);
const NO_ES_TUYA = { success: false, msg: "Solo podés modificar tus propias rutinas" };
const filtroEjercicios = (req, ids) =>
  esAdmin(req) ? { id: ids } : { id: ids, professorId: req.user.id };

const routinesController = {
  getAllRoutines: async (req, res, next) => {
    try {
      const where = {
        ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
        ...(req.query.professorId ? { professorId: req.query.professorId } : {}),
      };
      const allRoutines = await Routine.findAll({
        where,
        include: [
          {
            model: Exercise,
            as: "exercises",
            attributes: ["id", "name", "typeEx"],
          },
          {
            model: User,
            as: "professor",
            attributes: ["id", "first_name", "last_name"],
            ...(req.query.professorId
              ? { where: { id: req.query.professorId }, required: true }
              : {}),
          },
        ],
      });

      if (!allRoutines.length) {
        return res.status(200).json({
          success: true,
          msg: "No se encontraron rutinas",
          data: [],
        });
      }

      res.status(200).json({
        success: true,
        msg: "Todas las rutinas fueron enviadas",
        data: allRoutines,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },
  deleteRoutine: async (req, res, next) => {
    try {
      const { id } = req.params;

      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la rutina",
        });
      }

      const routine = await Routine.findByPk(id);

      if (!routine || routine.disabled) {
        return res.status(404).json({
          success: false,
          msg: "Rutina no encontrada o ya está deshabilitada",
        });
      }
      if (esAjena(req, routine.professorId)) return res.status(403).json(NO_ES_TUYA);

      await Exercise.update({ routineId: null }, { where: { routineId: id } });

      await routine.update({ disabled: true });

      res.status(200).json({
        success: true,
        msg: "Rutina eliminada (deshabilitada) con éxito",
        data: routine,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },

  getRoutineById: async (req, res, next) => {
    try {
      const { id } = req.params;

      const routine = await Routine.findOne({
        where: { id, disabled: false },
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
      });

      if (!routine) {
        return res.status(404).json({
          success: false,
          msg: "Rutina no encontrada",
        });
      }

      return res.status(200).json({
        success: true,
        msg: "Rutina encontrada",
        data: routine,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },

  updateRoutine: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { typeRoutine, descRoutine, exercises, professorId } = req.body;

      const routine = await Routine.findByPk(id);

      if (!routine) {
        return res.status(404).json({
          success: false,
          msg: "Rutina no encontrada",
        });
      }
      if (esAjena(req, routine.professorId)) return res.status(403).json(NO_ES_TUYA);

      const cambios = {};
      if (typeRoutine !== undefined) {
        if (!String(typeRoutine).trim()) {
          return res.status(400).json({ success: false, msg: "El tipo de rutina es obligatorio" });
        }
        cambios.typeRoutine = String(typeRoutine).trim();
      }
      if (descRoutine !== undefined) {
        if (!String(descRoutine).trim()) {
          return res.status(400).json({ success: false, msg: "La descripción es obligatoria" });
        }
        cambios.descRoutine = String(descRoutine).trim();
      }

      // Cambiar el profesor de la rutina solo lo puede hacer el admin
      if (professorId && Number(professorId) !== routine.professorId) {
        if (req.user?.role !== "admin") {
          return res.status(403).json({ success: false, msg: "Solo el admin puede cambiar el profesor" });
        }
        const profesor = await User.findByPk(professorId);
        if (!profesor || profesor.role !== "professor" || profesor.disabled) {
          return res.status(400).json({
            success: false,
            msg: "El profesor elegido no existe o no tiene rol de profesor",
            errors: { professorId: "El profesor elegido no existe o no tiene rol de profesor" },
          });
        }
        cambios.professorId = profesor.id;
      }

      await routine.update(cambios);

      if (Array.isArray(exercises)) {
        await Exercise.update({ routineId: null }, { where: { routineId: id } });
        if (exercises.length > 0) {
          await Exercise.update({ routineId: id }, { where: filtroEjercicios(req, exercises) });
        }
      }
      const updatedRoutine = await Routine.findByPk(id, {
        include: [
          {
            model: Exercise,
            as: "exercises",
            attributes: ["id", "name", "typeEx"],
          },
          {
            model: User,
            as: "professor",
            attributes: ["id", "first_name", "last_name"],
          },
        ],
      });

      return res.status(200).json({
        success: true,
        msg: "Rutina actualizada con éxito",
        data: updatedRoutine,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },
  createRoutine: async (req, res, next) => {
    try {
      const { typeRoutine, descRoutine, professorId, exercises } = req.body;

      if (!typeRoutine || !descRoutine) {
        return res.status(400).json({
          success: false,
          msg: "Faltan campos obligatorios",
        });
      }
      if (professorId && esAjena(req, professorId)) {
        return res.status(403).json({ success: false, msg: "Solo podés crear rutinas a tu nombre" });
      }
      const newRoutine = await Routine.create({
        typeRoutine,
        descRoutine,
        professorId: professorId || (esAdmin(req) ? null : req.user.id),
      });

      if (Array.isArray(exercises) && exercises.length > 0) {
        await Exercise.update(
          { routineId: newRoutine.id },
          { where: filtroEjercicios(req, exercises) },
        );
      }

      const routineWithRelations = await Routine.findByPk(newRoutine.id, {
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
      });

      res.status(201).json({
        success: true,
        msg: "Rutina creada con éxito",
        data: routineWithRelations,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },

  statusRoutine: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { disabled } = req.body;

      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la rutina",
        });
      }

      if (disabled === undefined) {
        return res.status(400).json({
          success: false,
          msg: "Falta el estado de la rutina",
        });
      }

      const routine = await Routine.findByPk(id);
      if (!routine) {
        return res
          .status(404)
          .json({ success: false, msg: "Rutina no encontrada" });
      }
      if (esAjena(req, routine.professorId)) return res.status(403).json(NO_ES_TUYA);

      await routine.update({ disabled });

      res.status(200).json({
        success: true,
        msg: `Estado de la rutina actualizado a ${
          disabled ? "deshabilitado" : "habilitado"
        }`,
        data: routine,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },
};

export default routinesController;
