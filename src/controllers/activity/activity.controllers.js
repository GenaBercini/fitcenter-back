import { Op, fn, col, where } from "sequelize";
import Activity from "../../models/Activity.js";
import User from "../../models/User.js";
import buscarUsuarioConRol from "../../utils/buscarUsuarioConRol.js";

const INCLUDE_INSTRUCTOR = [
  {
    model: User,
    as: "instructor",
    attributes: ["id", "first_name", "last_name", "email"],
  },
];

const MAX_CLASES_A_LA_VEZ = 2;

const LIMITES = {
  name: { min: 2, max: 40 },
  description: { max: 500 },
  capacity: { min: 1, max: 500 },
};

const limpiar = (valor) => String(valor ?? "").trim().replace(/\s+/g, " ");

const aMinutos = (hora) => {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(hora ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
};

const formatoHora = (hora) => String(hora ?? "").slice(0, 5);

const validarClase = (datos, { parcial = false } = {}) => {
  const { name, description, startTime, endTime, capacity } = datos;
  const errores = {};
  const vino = (valor) => !parcial || valor !== undefined;

  if (vino(name)) {
    const tipo = limpiar(name);
    if (!tipo) errores.name = "El tipo de clase es obligatorio";
    else if (tipo.length < LIMITES.name.min || tipo.length > LIMITES.name.max)
      errores.name = `El tipo de clase debe tener entre ${LIMITES.name.min} y ${LIMITES.name.max} caracteres`;
    else if (!/\p{L}/u.test(tipo)) errores.name = "El tipo de clase tiene que incluir letras";
    else if (!/^[\p{L}\d .&/-]+$/u.test(tipo))
      errores.name = "El tipo de clase solo puede tener letras, números, espacios y - . & /";
  }

  if (description !== undefined && description !== null) {
    if (limpiar(description).length > LIMITES.description.max)
      errores.description = `La descripción no puede superar los ${LIMITES.description.max} caracteres`;
  }

  if (vino(startTime) && aMinutos(startTime) === null)
    errores.startTime = "La hora de inicio no es válida";
  if (vino(endTime) && aMinutos(endTime) === null)
    errores.endTime = "La hora de fin no es válida";

  if (vino(capacity)) {
    const cupo = Number(capacity);
    if (capacity === "" || capacity === null || !Number.isInteger(cupo))
      errores.capacity = "El cupo tiene que ser un número entero";
    else if (cupo < LIMITES.capacity.min || cupo > LIMITES.capacity.max)
      errores.capacity = `El cupo debe estar entre ${LIMITES.capacity.min} y ${LIMITES.capacity.max}`;
  }

  return errores;
};

const responderErrores = (res, errores, status = 400) =>
  res.status(status).json({
    success: false,
    msg: Object.values(errores)[0],
    errors: errores,
  });

const controlarSuperposicion = async ({ name, inicio, fin, excludeId }) => {
  const condiciones = [where(fn("LOWER", fn("TRIM", col("name"))), limpiar(name).toLowerCase())];
  if (excludeId) condiciones.push({ id: { [Op.ne]: excludeId } });
  const mismoTipo = await Activity.findAll({ where: { [Op.and]: condiciones } });

  const pisadas = mismoTipo
    .map((a) => ({ clase: a, s: aMinutos(a.startTime), e: aMinutos(a.endTime) }))
    .filter(({ s, e }) => s !== null && e !== null && s < fin && inicio < e);

  const eventos = [];
  for (const { s, e } of pisadas) {
    eventos.push([Math.max(s, inicio), 1], [Math.min(e, fin), -1]);
  }
  eventos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let enCurso = 0;
  let maximo = 0;
  for (const [, cambio] of eventos) {
    enCurso += cambio;
    maximo = Math.max(maximo, enCurso);
  }

  if (maximo + 1 <= MAX_CLASES_A_LA_VEZ) return null;

  const horarios = pisadas
    .sort((a, b) => a.s - b.s)
    .map(({ clase }) => `${formatoHora(clase.startTime)} a ${formatoHora(clase.endTime)}`)
    .join(", ");
  const nombre = pisadas[0]?.clase.name || limpiar(name);
  return `No puede haber más de ${MAX_CLASES_A_LA_VEZ} clases de "${nombre}" a la vez. En ese horario ya están las de ${horarios}.`;
};

// Un instructor no puede dar dos clases que se pisen en el horario, sean del tipo que sean.
const controlarInstructorOcupado = async ({ instructorId, inicio, fin, excludeId, esPropia }) => {
  const condiciones = { instructorId };
  if (excludeId) condiciones.id = { [Op.ne]: excludeId };
  const suyas = await Activity.findAll({ where: condiciones, order: [["startTime", "ASC"]] });

  const choque = suyas.find((a) => {
    const s = aMinutos(a.startTime);
    const e = aMinutos(a.endTime);
    return s !== null && e !== null && s < fin && inicio < e;
  });
  if (!choque) return null;

  const horario = `de ${formatoHora(choque.startTime)} a ${formatoHora(choque.endTime)}`;
  return esPropia
    ? `Ya tenés la clase de "${choque.name}" ${horario}. No podés dar dos clases al mismo tiempo.`
    : `Ese instructor ya tiene la clase de "${choque.name}" ${horario}. No puede dar dos clases al mismo tiempo.`;
};

const responderInstructorOcupado = (req, res, mensaje) =>
  responderErrores(res, { [esAdmin(req) ? "instructorId" : "startTime"]: mensaje }, 409);

const esAdmin = (req) => req.user?.role === "admin";
const esAjena = (req, instructorId) => !esAdmin(req) && String(instructorId) !== String(req.user?.id);
const NO_ES_TUYA = { success: false, msg: "Solo podés modificar tus propias clases" };

const activityController = {
  getAllActivities: async (req, res) => {
    try {
      const where = {
        ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
        ...(req.query.instructorId ? { instructorId: req.query.instructorId } : {}),
      };
      const activities = await Activity.findAll({
        where,
        include: INCLUDE_INSTRUCTOR,
        order: [["startTime", "ASC"]],
      });
      res.status(200).json(activities);
    } catch (err) {
      console.error("Error al obtener actividades:", err);
      res.status(500).send("Error en la base de datos");
    }
  },

  getActivityById: async (req, res) => {
    try {
      const activity = await Activity.findOne({
        where: {
          id: req.params.id,
          ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
        },
        include: INCLUDE_INSTRUCTOR,
      });

      if (!activity) return res.status(404).send("Clase no encontrada");
      res.json(activity);
    } catch (err) {
      console.error("Error al obtener actividad:", err);
      res.status(500).send("Error en la base de datos");
    }
  },

  createActivity: async (req, res) => {
    try {
      const { name, startTime, endTime, capacity, instructorId, description } = req.body;

      const errores = validarClase({ name, description, startTime, endTime, capacity });
      if (!instructorId) errores.instructorId = "Elegí el instructor que dicta la clase";
      if (Object.keys(errores).length) return responderErrores(res, errores);
      if (esAjena(req, instructorId)) {
        return res.status(403).json({ success: false, msg: "Solo podés crear clases a tu nombre" });
      }

      const inicio = aMinutos(startTime);
      const fin = aMinutos(endTime);
      if (fin <= inicio) {
        return responderErrores(res, { endTime: "La hora de fin tiene que ser posterior a la de inicio" });
      }

      const instructor = await buscarUsuarioConRol(instructorId, "instructor");
      if (!instructor) {
        return responderErrores(res, {
          instructorId: "El instructor elegido no existe o no tiene rol de instructor",
        });
      }

      const ocupado = await controlarInstructorOcupado({
        instructorId: instructor.id,
        inicio,
        fin,
        esPropia: !esAdmin(req),
      });
      if (ocupado) return responderInstructorOcupado(req, res, ocupado);

      const superposicion = await controlarSuperposicion({ name, inicio, fin });
      if (superposicion) return responderErrores(res, { startTime: superposicion }, 409);

      const newActivity = await Activity.create({
        name: limpiar(name),
        startTime,
        endTime,
        capacity: Number(capacity),
        description: description ? limpiar(description) : null,
        instructorId: instructor.id,
      });

      const activityWithInstructor = await Activity.findByPk(newActivity.id, {
        include: INCLUDE_INSTRUCTOR,
      });

      res.status(201).json(activityWithInstructor);
    } catch (err) {
      console.error("Error al crear actividad:", err);
      res.status(500).json({ success: false, msg: "Error al crear la clase" });
    }
  },

  updateActivity: async (req, res) => {
    try {
      const activity = await Activity.findByPk(req.params.id);
      if (!activity) {
        return res.status(404).json({ success: false, msg: "Clase no encontrada" });
      }
      if (esAjena(req, activity.instructorId)) return res.status(403).json(NO_ES_TUYA);

      const { name, startTime, endTime, capacity, description, instructorId } = req.body;

      const errores = validarClase(
        { name, description, startTime, endTime, capacity },
        { parcial: true }
      );
      if (Object.keys(errores).length) return responderErrores(res, errores);

      const nombreFinal = name !== undefined ? name : activity.name;
      const inicio = aMinutos(startTime !== undefined ? startTime : activity.startTime);
      const fin = aMinutos(endTime !== undefined ? endTime : activity.endTime);
      if (fin <= inicio) {
        return responderErrores(res, { endTime: "La hora de fin tiene que ser posterior a la de inicio" });
      }

      const cambios = {};
      if (name !== undefined) cambios.name = limpiar(name);
      if (startTime !== undefined) cambios.startTime = startTime;
      if (endTime !== undefined) cambios.endTime = endTime;
      if (capacity !== undefined) cambios.capacity = Number(capacity);
      if (description !== undefined) cambios.description = description ? limpiar(description) : null;

      if (instructorId !== undefined && String(instructorId) !== String(activity.instructorId)) {
        if (!esAdmin(req)) {
          return res.status(403).json({ success: false, msg: "Solo el admin puede cambiar el instructor" });
        }
        const instructor = await buscarUsuarioConRol(instructorId, "instructor");
        if (!instructor) {
          return responderErrores(res, {
            instructorId: "El instructor elegido no existe o no tiene rol de instructor",
          });
        }
        cambios.instructorId = instructor.id;
      }

      const ocupado = await controlarInstructorOcupado({
        instructorId: cambios.instructorId ?? activity.instructorId,
        inicio,
        fin,
        excludeId: activity.id,
        esPropia: !esAdmin(req),
      });
      if (ocupado) return responderInstructorOcupado(req, res, ocupado);

      const superposicion = await controlarSuperposicion({
        name: nombreFinal,
        inicio,
        fin,
        excludeId: activity.id,
      });
      if (superposicion) return responderErrores(res, { startTime: superposicion }, 409);

      await activity.update(cambios);
      const actualizada = await Activity.findByPk(activity.id, { include: INCLUDE_INSTRUCTOR });

      res.json(actualizada);
    } catch (err) {
      console.error("Error al actualizar actividad:", err);
      res.status(500).json({ success: false, msg: "Error al actualizar la clase" });
    }
  },

  statusActivity: async (req, res) => {
    const { disabled } = req.body;
    if (typeof disabled !== "boolean") {
      return res.status(400).json({ message: "Falta el estado de la clase" });
    }
    const activity = await Activity.findByPk(req.params.id);
    if (!activity) return res.status(404).json({ message: "Clase no encontrada" });
    if (esAjena(req, activity.instructorId)) return res.status(403).json(NO_ES_TUYA);
    await activity.update({ disabled });
    res.json(activity);
  },

  deleteActivity: async (req, res) => {
    try {
      const activity = await Activity.findByPk(req.params.id);
      if (!activity) {
        return res.status(404).json({ success: false, msg: "Clase no encontrada" });
      }
      if (esAjena(req, activity.instructorId)) return res.status(403).json(NO_ES_TUYA);

      await activity.destroy();
      res.json({ success: true, message: "Clase eliminada", id: req.params.id });
    } catch (err) {
      console.error("Error al eliminar actividad:", err);
      res.status(500).json({ success: false, msg: "Error al eliminar la clase" });
    }
  },

  inscribeActivity: async (req, res) => {
    try {
      const { id } = req.params;
      const activity = await Activity.findByPk(id);

      if (!activity || activity.disabled) {
        return res
          .status(404)
          .json({ success: false, message: "Clase no encontrada" });
      }

      if (activity.capacity > 0) {
        activity.capacity -= 1;
        await activity.save();
        return res.json({
          success: true,
          message: `Inscripción confirmada en ${activity.name}`,
          activity,
        });
      } else {
        return res.status(400).json({
          success: false,
          message: `No quedan cupos en ${activity.name}`,
        });
      }
    } catch (err) {
      console.error("Error en inscripción:", err);
      res.status(500).json({ success: false, message: "Error en la base de datos" });
    }
  },
};

export default activityController;