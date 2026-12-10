import Exercise from "../../models/Exercise.js";
import User from "../../models/User.js";

const LIMITES_EJERCICIO = {
  name: { min: 2, max: 80 },
  typeEx: { min: 2, max: 40 },
};

const limpiar = (valor) => String(valor ?? "").trim().replace(/\s+/g, " ");

const SOLO_LETRAS_TIPO = /^[\p{L} ,/-]+$/u;
const TIENE_LETRA = /\p{L}/u;

const validarEjercicio = ({ name, typeEx }, { parcial = false } = {}) => {
  const errores = {};
  const { name: limName, typeEx: limTipo } = LIMITES_EJERCICIO;

  if (!parcial || name !== undefined) {
    const nombre = limpiar(name);
    if (!nombre) errores.name = "El nombre del ejercicio es obligatorio";
    else if (nombre.length < limName.min || nombre.length > limName.max)
      errores.name = `El nombre debe tener entre ${limName.min} y ${limName.max} caracteres`;
    else if (!TIENE_LETRA.test(nombre)) errores.name = "El nombre tiene que incluir letras";
  }

  if (!parcial || typeEx !== undefined) {
    const tipo = limpiar(typeEx);
    if (!tipo) errores.typeEx = "El tipo de ejercicio es obligatorio";
    else if (tipo.length < limTipo.min || tipo.length > limTipo.max)
      errores.typeEx = `El tipo debe tener entre ${limTipo.min} y ${limTipo.max} caracteres`;
    else if (!SOLO_LETRAS_TIPO.test(tipo))
      errores.typeEx = "El tipo solo puede tener letras, espacios, comas, guiones o barras";
  }

  return errores;
};

const responderErrores = (res, errores) =>
  res.status(400).json({
    success: false,
    msg: Object.values(errores)[0],
    errors: errores,
  });

const buscarProfesor = async (professorId) => {
  const id = Number(professorId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const profesor = await User.findByPk(id);
  return profesor && profesor.role === "professor" && !profesor.disabled && profesor.approved ? profesor : null;
};

const esAjeno = (req, professorId) =>
  req.user?.role !== "admin" && String(professorId) !== String(req.user?.id);
const NO_ES_TUYO = { success: false, msg: "Solo podés modificar tus propios ejercicios" };

const exercisesControllers = {
  getAllExercises: async (req, res, next) => {
    try {
      const allExercises = await Exercise.findAll({
        where: {
          ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
          ...(req.query.professorId
            ? { professorId: req.query.professorId }
            : {}),
        },
        include: [
          {
            model: User,
            as: "professor",
            attributes: ["id", "first_name", "last_name", "email"],
          },
        ],
        order: [["createdAt", "DESC"]],
      });

      if (!allExercises.length) {
        return res.status(400).json({
          success: false,
          msg: "Ejercicios no encontrados",
        });
      }

      res.status(200).json({
        success: true,
        msg: "Todos los ejercicios fueron enviados",
        data: allExercises,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },

  getExerciseByid: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID del ejercicio",
        });
      }

      const exercise = await Exercise.findOne({
        where: {
          id,
          ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
        },
      });

      if (!exercise) {
        return res.status(404).json({
          success: false,
          msg: "Ejercicio no encontrado",
        });
      }

      res.status(200).json({
        success: true,
        msg: "categoria encontrada",
        data: exercise,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },

  createExercise: async (req, res, next) => {
    try {
      const { name, typeEx, professorId } = req.body;

      const errores = validarEjercicio({ name, typeEx });
      if (!professorId) errores.professorId = "Elegí el profesor al que pertenece el ejercicio";
      if (Object.keys(errores).length) return responderErrores(res, errores);
      if (esAjeno(req, professorId)) {
        return res.status(403).json({ success: false, msg: "Solo podés crear ejercicios a tu nombre" });
      }

      const profesor = await buscarProfesor(professorId);
      if (!profesor) {
        return responderErrores(res, {
          professorId: "El profesor elegido no existe o no tiene rol de profesor",
        });
      }

      const newExercise = await Exercise.create({
        name: limpiar(name),
        typeEx: limpiar(typeEx),
        professorId: profesor.id,
      });

      res.status(200).json({
        success: true,
        msg: "Ejercicio creado con exitoso",
        data: newExercise,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },
  deleteExercise: async (req, res) => {
    try {
      const exercise = await Exercise.findByPk(req.params.id);
      if (!exercise) {
        return res.status(404).json({ msg: "Ejercicio no encontrado" });
      }
      if (esAjeno(req, exercise.professorId)) return res.status(403).json(NO_ES_TUYO);

      await exercise.destroy();

      return res.json({ msg: "Ejercicio eliminado correctamente" });
    } catch (err) {
      res.status(500).json({ msg: "Error al eliminar ejercicio" });
    }
  },
  updateExercise: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { name, typeEx, professorId } = req.body;

      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID del ejercicio",
        });
      }

      if (!name && !typeEx && !professorId) {
        return res.status(400).json({
          success: false,
          msg: "No hay información para actualizar",
        });
      }

      const exercise = await Exercise.findByPk(id);
      if (!exercise) {
        return res.status(404).json({
          success: false,
          msg: "Ejercicio no encontrado",
        });
      }
      if (esAjeno(req, exercise.professorId)) return res.status(403).json(NO_ES_TUYO);

      const errores = validarEjercicio({ name, typeEx }, { parcial: true });
      if (Object.keys(errores).length) return responderErrores(res, errores);

      const cambios = {};
      if (name !== undefined) cambios.name = limpiar(name);
      if (typeEx !== undefined) cambios.typeEx = limpiar(typeEx);

      // Cambiar el profesor del ejercicio solo lo puede hacer el admin
      if (professorId && Number(professorId) !== exercise.professorId) {
        if (req.user?.role !== "admin") {
          return res.status(403).json({ success: false, msg: "Solo el admin puede cambiar el profesor" });
        }
        const profesor = await buscarProfesor(professorId);
        if (!profesor) {
          return responderErrores(res, {
            professorId: "El profesor elegido no existe o no tiene rol de profesor",
          });
        }
        cambios.professorId = profesor.id;
      }

      await exercise.update(cambios);

      res.status(200).json({
        success: true,
        msg: "Ejercicio actualizado",
        data: exercise,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },

  statusExercise: async (req, res, next) => {
    try {
      const { disabled } = req.body;
      if (typeof disabled !== "boolean") {
        return res.status(400).json({ message: "Falta el estado del ejercicio" });
      }
      const exercise = await Exercise.findByPk(req.params.id);
      if (!exercise) {
        return res.status(404).json({ message: "Ejercicio no encontrado" });
      }
      if (esAjeno(req, exercise.professorId)) return res.status(403).json(NO_ES_TUYO);
      await exercise.update({ disabled });
      res.json({ success: true, data: exercise });
    } catch (error) {
      next(error);
    }
  },
};

export default exercisesControllers;