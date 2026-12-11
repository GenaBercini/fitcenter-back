import { fn, col, where } from "sequelize";
import User from "../../models/User.js";
import {
  supabase,
  updateUserImage,
  createUserImage,
  deleteUserImage,
} from "../../../config/supabase.config.js";
import stripe from "../../../config/stripe.js";
import ErrorResponse from "../../utils/errorConstructor.js";
import { enviarMailConfirmacion } from "../../utils/mailRegistro.js";
import { usuarioDelToken, MENSAJE_PENDIENTE, MENSAJE_BAJA, MENSAJE_RECHAZO, errorDeCuenta, esDuenioOAdmin } from "../../middlewares/auth.js";
import Activity from "../../models/Activity.js";
import Schedule from "../../models/Schedule.js";
import Inscription from "../../models/Inscription.js";
import sequelize from "../../../config/database.js";
import { activarMembresia, fecha, lineaMembresia, membresiaVigente, montoMembresia } from "../../utils/membresia.js";


const redirectUrl = process.env.FRONTEND_URL || "http://localhost:5173/";

export const IMAGEN_POR_DEFECTO =
  "https://cgkwvxeecaiaejwsuurm.supabase.co/storage/v1/object/public/user-images/public/4b194a8e-e783-4d30-8da4-3719363e89a8.png";

const ROLES_REGISTRO = ["client", "professor", "instructor"];

const limpiar = (valor) => String(valor ?? "").trim().replace(/\s+/g, " ");

const REGLAS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  nombre: /^[\p{L}' -]{2,50}$/u,
  telefono: /^[0-9]{7,15}$/,
};

const passwordValida = (p) =>
  typeof p === "string" && p.length >= 6 && (p.match(/[A-Z]/g) || []).length >= 2 && /[0-9]/.test(p);

// La matrícula la genera el sistema a partir del id, así nunca se repite
const matriculaPara = (user) => `${user.role === "professor" ? "PRO" : "INS"}-${String(user.id).padStart(5, "0")}`;

const validarRegistro = (d) => {
  const errores = {};
  if (!REGLAS.email.test(d.email)) errores.email = "El email no es válido";
  if (!passwordValida(d.password))
    errores.password = "La contraseña debe tener 6 caracteres, 2 mayúsculas y un número";
  if (!REGLAS.nombre.test(d.first_name)) errores.first_name = "El nombre solo puede tener letras (2 a 50)";
  if (!REGLAS.nombre.test(d.last_name)) errores.last_name = "El apellido solo puede tener letras (2 a 50)";
  if (d.phone && !REGLAS.telefono.test(d.phone)) errores.phone = "El celular solo puede tener números (7 a 15)";
  if (d.address && (d.address.length < 5 || d.address.length > 120))
    errores.address = "La dirección debe tener entre 5 y 120 caracteres";
  if (!ROLES_REGISTRO.includes(d.role)) errores.role = "Elegí si te registrás como cliente, profesor o instructor";
  return errores;
};

const esFotoNueva = (image) => typeof image === "string" && image.startsWith("data:image/");

const buscarUsuarioPorEmail = (email) =>
  User.findOne({ where: where(fn("LOWER", col("email")), email.toLowerCase()) });

const buscarCuentaAuthPorEmail = async (email) => {
  const porPagina = 1000;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: porPagina });
    if (error) throw error;
    const cuenta = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (cuenta) return cuenta;
    if (data.users.length < porPagina) return null;
  }
  return null;
};

const ultimosReenvios = new Map();

const emailYaRegistradoEnAuth = (error) =>
  error?.code === "email_exists" || /already (been )?registered/i.test(error?.message || "");

const crearCuentaAuth = async ({ email, password, first_name, last_name, role }) => {
  const pedir = () =>
    supabase.auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { redirectTo: redirectUrl, data: { first_name, last_name, role } },
    });

  let { data, error } = await pedir();

  if (error && emailYaRegistradoEnAuth(error)) {
    const cuenta = await buscarCuentaAuthPorEmail(email);
    const enNuestraBase = cuenta ? await User.findOne({ where: { uid: cuenta.id } }) : null;
    if (cuenta && !enNuestraBase) {
      await supabase.auth.admin.deleteUser(cuenta.id);
      ({ data, error } = await pedir());
    }
  }

  if (error) {
    if (emailYaRegistradoEnAuth(error)) {
      throw new ErrorResponse("Ya hay una cuenta registrada con ese email. Iniciá sesión.", 409);
    }
    throw new ErrorResponse(`No se pudo crear la cuenta: ${error.message}`, 400);
  }
  return { uid: data.user.id, link: data.properties.action_link };
};

const separarNombre = (completo = "") => {
  const partes = limpiar(completo).split(" ").filter(Boolean);
  return { first_name: partes[0] || "", last_name: partes.slice(1).join(" ") || null };
};

// Dar de baja no corta el mes ya pagado: frena la renovación y el plan sigue hasta que vence
const suscripcionesActivas = async (user) => {
  const subs = [];
  for await (const sub of stripe.subscriptions.list({ status: "active", limit: 100 })) {
    if (sub.metadata?.userId === String(user.id)) subs.push(sub);
  }
  return subs;
};

const frenarRenovacion = async (user, cancelar) => {
  try {
    for (const sub of await suscripcionesActivas(user)) {
      await stripe.subscriptions.update(sub.id, { cancel_at_period_end: cancelar });
    }
  } catch (err) {
    console.error("No se pudieron revisar las suscripciones de Stripe:", err.message);
  }
  await user.update({ membershipCancelled: cancelar });
};

const cambiarRenovacion = async (req, res, next, cancelar) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));
    if (!membresiaVigente(user)) return next(new ErrorResponse("No tiene una membresía activa", 400));
    if (!cancelar && !(await suscripcionesActivas(user)).length) {
      return next(
        new ErrorResponse(
          `La suscripción ya terminó en Stripe y no se puede reactivar. El plan sigue hasta el ${fecha(user.membershipEndDate)} y después se puede pagar de nuevo.`,
          409,
        ),
      );
    }

    await frenarRenovacion(user, cancelar);
    res.json({
      success: true,
      message: cancelar
        ? `Membresía dada de baja: sigue activa hasta el ${fecha(user.membershipEndDate)} y no se renueva`
        : "La membresía se va a renovar normalmente",
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const userController = {
  createUser: async (req, res, next) => {
    let uid = null;
    let fotoSubida = false;
    let nuevoUsuario = null;

    try {
      const datos = {
        first_name: limpiar(req.body.first_name),
        last_name: limpiar(req.body.last_name),
        address: limpiar(req.body.address),
        phone: limpiar(req.body.phone).replace(/[\s-]/g, ""),
        email: limpiar(req.body.email).toLowerCase(),
        password: req.body.password,
        role: limpiar(req.body.role),
        image: req.body.image,
      };

      if (datos.role === "admin") {
        return next(new ErrorResponse("No se puede crear una cuenta de administrador desde el registro", 403));
      }
      const errores = validarRegistro(datos);
      if (Object.keys(errores).length) {
        return res.status(400).json({
          status: "error",
          success: false,
          message: Object.values(errores)[0],
          errors: errores,
        });
      }
      if (await buscarUsuarioPorEmail(datos.email)) {
        return next(new ErrorResponse("Ya hay una cuenta registrada con ese email. Iniciá sesión.", 409));
      }

      const cuenta = await crearCuentaAuth(datos);
      uid = cuenta.uid;

      const avisos = [];
      let image_url = IMAGEN_POR_DEFECTO;
      if (esFotoNueva(datos.image)) {
        const foto = await createUserImage(supabase, uid, datos.image);
        if (foto.success) {
          image_url = foto.url;
          fotoSubida = true;
        } else {
          console.warn("No se pudo subir la foto de perfil:", foto.error);
          avisos.push(
            `No pudimos subir tu foto (${foto.error}), así que te pusimos una por defecto. Podés cambiarla después desde tu perfil.`
          );
        }
      }

      // Profesores e instructores quedan pendientes, salvo que los cree un admin desde el dashboard
      const esStaff = datos.role === "professor" || datos.role === "instructor";
      const quienCrea = esStaff ? await usuarioDelToken(req) : null;
      const aprobado = !esStaff || quienCrea?.role === "admin";
      nuevoUsuario = await User.create({
        first_name: datos.first_name,
        last_name: datos.last_name,
        address: datos.address || null,
        phone: datos.phone || null,
        email: datos.email,
        uid,
        role: datos.role,
        image_url,
        approved: aprobado,
      });
      if (esStaff) await nuevoUsuario.update({ registration_number: matriculaPara(nuevoUsuario) });

      try {
        await enviarMailConfirmacion({ to: datos.email, nombre: datos.first_name, link: cuenta.link });
      } catch (err) {
        console.error("No se pudo mandar el mail de confirmación:", err.message);
        throw new ErrorResponse(
          "No pudimos mandarte el mail de confirmación, así que no se creó la cuenta. Probá de nuevo en unos minutos.",
          502
        );
      }

      res.status(201).json({
        success: true,
        msg: aprobado
          ? `Te mandamos un mail a ${datos.email} para confirmar tu cuenta.`
          : `Te mandamos un mail a ${datos.email} para confirmar tu cuenta. Además, un administrador tiene que aprobarla antes de que puedas entrar.`,
        data: nuevoUsuario,
        warnings: avisos,
      });
    } catch (error) {
      if (nuevoUsuario) await nuevoUsuario.destroy().catch((e) => console.error("Rollback usuario:", e.message));
      if (fotoSubida) await deleteUserImage(supabase, uid);
      if (uid) {
        const { error: errBorrar } = await supabase.auth.admin.deleteUser(uid);
        if (errBorrar) console.error("Rollback cuenta de Supabase:", errBorrar.message);
      }
      next(error);
    }
  },
  // Siempre responde lo mismo, para no revelar qué emails tienen cuenta.
  resendConfirmation: async (req, res, next) => {
    try {
      const email = limpiar(req.body?.email).toLowerCase();
      if (!REGLAS.email.test(email)) return next(new ErrorResponse("El email no es válido", 400));

      const respuesta = {
        success: true,
        msg: `Si ${email} tiene una cuenta sin confirmar, te mandamos un mail nuevo. Revisá también la carpeta de spam.`,
      };

      const usuario = await buscarUsuarioPorEmail(email);
      if (!usuario?.uid) return res.json(respuesta);

      const { data: info, error } = await supabase.auth.admin.getUserById(usuario.uid);
      if (error || !info?.user || info.user.email_confirmed_at) return res.json(respuesta);

      const ahora = Date.now();
      if (ahora - (ultimosReenvios.get(email) || 0) < 60 * 1000) {
        return next(new ErrorResponse("Ya te mandamos un mail hace menos de un minuto. Esperá un poco antes de pedir otro.", 429));
      }
      ultimosReenvios.set(email, ahora);

      const { data, error: errLink } = await supabase.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo: redirectUrl },
      });
      if (errLink) throw new ErrorResponse(`No se pudo generar el link: ${errLink.message}`, 400);

      await enviarMailConfirmacion({ to: email, nombre: usuario.first_name, link: data.properties.action_link });
      res.json(respuesta);
    } catch (error) {
      next(error);
    }
  },
  getAllUsers: async (req, res, next) => {
    try {
      const users = await User.findAll();
      res.status(201).json({
        success: true,
        message: "Usuarios obtenidos correctamente",
        data: users,
      });
    } catch (error) {
      next(error);
    }
  },
  getUserById: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) return next(new ErrorResponse("ID no puede ser nulo", 400));

      const user = await User.findByPk(id);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));

      res.status(201).json({
        success: true,
        message: "Usuario obtenido correctamente",
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },
  getUsersByRole: async (req, res, next) => {
    try {
      const { role } = req.params;
      if (!role)
        return next(new ErrorResponse("El rol no puede ser nulo", 400));

      const users = await User.findAll({
        where: { role },
      });

      if (!users || users.length === 0)
        return next(
          new ErrorResponse("No se encontraron usuarios con ese rol", 404),
        );

      res.status(200).json({
        success: true,
        message: "Usuarios obtenidos correctamente",
        data: users,
      });
    } catch (error) {
      next(error);
    }
  },

  updateUser: async (req, res, next) => {
    try {
      const { id } = req.params;
      const {
        first_name,
        last_name,
        address,
        phone,
        matricula,
        email,
        role,
        registration_number,
        image,
      } = req.body;

      if (!id) return next(new ErrorResponse("ID no puede ser nulo", 400));

      if (
        !first_name &&
        !last_name &&
        !address &&
        !phone &&
        !matricula &&
        !email &&
        !role &&
        !registration_number &&
        !image
      ) {
        return next(
          new ErrorResponse("Debes modificar al menos un campo", 400),
        );
      }

      const user = await User.findByPk(id);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));

      const errores = {};
      if (first_name && !REGLAS.nombre.test(limpiar(first_name)))
        errores.first_name = "El nombre solo puede tener letras (2 a 50)";
      if (last_name && !REGLAS.nombre.test(limpiar(last_name)))
        errores.last_name = "El apellido solo puede tener letras (2 a 50)";
      if (phone && !REGLAS.telefono.test(limpiar(phone).replace(/[\s-]/g, "")))
        errores.phone = "El celular solo puede tener números (7 a 15)";
      if (address && (limpiar(address).length < 5 || limpiar(address).length > 120))
        errores.address = "La dirección debe tener entre 5 y 120 caracteres";
      if (Object.keys(errores).length) {
        return res.status(400).json({
          success: false,
          message: Object.values(errores)[0],
          errors: errores,
        });
      }

      // El email es el de la cuenta de Supabase: si cambiara solo acá, no podría iniciar sesión
      if (email && limpiar(email).toLowerCase() !== user.email) {
        return next(new ErrorResponse("El email no se puede cambiar", 400));
      }

      // Solo un admin puede cambiar el rol (si no, cualquiera se haría admin)
      if (role && role !== user.role && req.user?.role !== "admin") {
        return next(new ErrorResponse("No podés cambiar tu propio rol", 403));
      }

      const rolFinal = role || user.role;
      const esStaff = rolFinal === "professor" || rolFinal === "instructor";
      let result;
      if (image) {
        result = await updateUserImage(supabase, user.uid, image);
        if (!result.success)
          return next(new ErrorResponse(`Error al actualizar imagen: ${result.error}`, 400));
      }

      await user.update({
        first_name,
        last_name,
        address,
        phone,
        email,
        role,
        image_url: image ? result.url : user.image_url,
      });
      if (esStaff && !user.registration_number) await user.update({ registration_number: matriculaPara(user) });

      res.status(200).json({
        success: true,
        message: "Usuario actualizado correctamente",
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },
  statusUser: async (req, res, next) => {
    try {
      const { disabled } = req.body || {};
      if (typeof disabled !== "boolean") return next(new ErrorResponse("Falta el estado de la cuenta", 400));
      const user = await User.findByPk(req.params.id);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));
      if (user.role === "admin") {
        return next(new ErrorResponse("No se puede dar de baja a un administrador", 400));
      }

      await user.update({ disabled });
      if (disabled && user.role === "client" && membresiaVigente(user) && !user.membershipCancelled) {
        await frenarRenovacion(user, true);
      }
      res.json({
        success: true,
        message: disabled ? "Cuenta dada de baja" : "Cuenta habilitada de nuevo",
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },

  approveUser: async (req, res, next) => {
    try {
      const user = await User.findByPk(req.params.id);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));

      const rechazar = req.body?.rejected === true;
      const approved = !rechazar && req.body?.approved !== false;
      await user.update({ approved, rejected: rechazar });

      res.status(200).json({
        success: true,
        message: rechazar ? "Solicitud rechazada" : approved ? "Cuenta aprobada" : "Cuenta pasada a pendiente",
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },
  deleteUser: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) return next(new ErrorResponse("ID no puede ser nulo", 400));

      const user = await User.findByPk(id);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));

      const clases = await Activity.count({ where: { instructorId: user.id } });
      if (clases) {
        return next(
          new ErrorResponse(`Este instructor dicta ${clases} clase(s). Asignalas a otro instructor o borralas antes de eliminarlo.`, 409),
        );
      }

      await sequelize.transaction(async (t) => {
        const inscripciones = await Inscription.findAll({
          where: { userId: user.id },
          include: [Activity, Schedule],
          transaction: t,
        });
        for (const inscripcion of inscripciones) {
          const lugar = inscripcion.type === "activity" ? inscripcion.Activity : inscripcion.type === "schedule" ? inscripcion.Schedule : null;
          if (lugar) await lugar.increment("capacity", { by: 1, transaction: t });
          await inscripcion.destroy({ transaction: t });
        }
        await user.destroy({ transaction: t });
      });
      res.status(201).json({
        success: true,
        message: "Usuario eliminado correctamente",
      });
    } catch (error) {
      next(error);
    }
  },

  loginUser: async (req, res, next) => {
    const { email, password } = req.body;
    try {
      if (!email || !password) {
        return next(
          new ErrorResponse("Email y contraseña son obligatorios", 400),
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        const mensajes = {
          email_not_confirmed:
            "Todavía no confirmaste tu email. Revisá tu casilla (y la carpeta de spam) y tocá el link que te mandamos.",
          invalid_credentials: "Email o contraseña incorrectos",
        };
        const err = new ErrorResponse(mensajes[error.code] || error.message, 400);
        err.code = error.code;
        return next(err);
      }

      const userDB = await User.findOne({ where: { uid: data.user.id } });
      if (!userDB) return next(new ErrorResponse("Usuario no encontrado", 404));
      const bloqueo = errorDeCuenta(userDB);
      if (bloqueo) {
        const err = new ErrorResponse(bloqueo.mensaje, 403);
        err.code = bloqueo.code;
        return next(err);
      }

      res.cookie("sb-access-token", data.session?.access_token || "", {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24,
      });

      res.json({
        success: true,
        message: "Usuario logueado correctamente",
        token: data.session?.access_token || "",
        data: userDB,
      });
    } catch (error) {
      next(error);
    }
  },

  sessionUser: async (req, res, next) => {
    try {
      const token =
        req.cookies?.["sb-access-token"] ||
        req.headers.authorization?.replace("Bearer ", "");
      if (!token) return next(new ErrorResponse("No autenticado", 401));

      const { data, error } = await supabase.auth.getUser(token);
      if (error) return next(new ErrorResponse(error.message, 401));

      const userDB = await User.findOne({ where: { uid: data.user.id } });
      if (!userDB) return next(new ErrorResponse("Usuario no encontrado", 404));
      if (errorDeCuenta(userDB)) return next(new ErrorResponse(errorDeCuenta(userDB).mensaje, 403));
      res.json({
        success: true,
        message: "Sesion encontrada",
        token: token,
        data: userDB,
      });
    } catch (error) {
      next(error);
    }
  },

  logoutUser: async (req, res) => {
    try {
      res.clearCookie("sb-access-token");
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  },
  googleLogin: async (req, res, next) => {
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectUrl },
      });

      if (error) return next(new ErrorResponse(error.message, 400));

      res.redirect(data.url);
    } catch (error) {
      next(error);
    }
  },
  googleSave: async (req, res, next) => {
    try {
      const { token } = req.body;
      if (!token) return next(new ErrorResponse("Falta el token de la sesión", 400));

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) {
        return next(new ErrorResponse("La sesión no es válida o venció. Probá de nuevo.", 401));
      }
      const cuenta = data.user;

      let userDB = await User.findOne({ where: { uid: cuenta.id } });
      let nuevo = false;

      if (!userDB) {
        if (cuenta.email && (await buscarUsuarioPorEmail(cuenta.email))) {
          return next(
            new ErrorResponse(
              "Ese email ya está registrado con contraseña. Iniciá sesión con tu email y contraseña.",
              409
            )
          );
        }

        const meta = cuenta.user_metadata || {};
        const { first_name, last_name } = separarNombre(meta.full_name || meta.name || "");
        userDB = await User.create({
          uid: cuenta.id,
          email: (cuenta.email || "").toLowerCase(),
          first_name: first_name || null,
          last_name,
          role: "client",
          image_url: meta.avatar_url || meta.picture || IMAGEN_POR_DEFECTO,
        });
        nuevo = true;
      }

      if (userDB.disabled) {
        const err = new ErrorResponse(MENSAJE_BAJA, 403);
        err.code = "account_disabled";
        return next(err);
      }
      if (userDB.rejected) {
        const err = new ErrorResponse(MENSAJE_RECHAZO, 403);
        err.code = "account_rejected";
        return next(err);
      }
      if (!userDB.approved) {
        const err = new ErrorResponse(
          "¡Listo, confirmaste tu email! " + MENSAJE_PENDIENTE,
          403
        );
        err.code = "pending_approval";
        return next(err);
      }

      res.cookie("sb-access-token", token, {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24,
      });

      res.json({
        success: true,
        message: nuevo ? "Cuenta creada con Google" : "Sesión iniciada",
        token,
        data: userDB,
        nuevo,
      });
    } catch (error) {
      next(error);
    }
  },
  cancelMembership: async (req, res, next) => cambiarRenovacion(req, res, next, true),

  resumeMembership: async (req, res, next) => cambiarRenovacion(req, res, next, false),


  membershipPrices: async (req, res, next) => {
    try {
      const [Basic, Premium] = await Promise.all([montoMembresia("Basic"), montoMembresia("Premium")]);
      res.json({ success: true, data: { Basic, Premium } });
    } catch (error) {
      next(error);
    }
  },

  confirmMembership: async (req, res, next) => {
    try {
      const { sessionId } = req.body || {};
      if (!sessionId) return next(new ErrorResponse("Falta el id del pago", 400));

      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["subscription.latest_invoice"],
      });
      const metadata = session.metadata || {};
      if (metadata.membershipPayment !== "true" || !esDuenioOAdmin(req, metadata.userId)) {
        return next(new ErrorResponse("Ese pago no es tuyo", 403));
      }
      const invoice = session.subscription?.latest_invoice;
      if (session.payment_status !== "paid" || !invoice?.id) {
        return next(new ErrorResponse("El pago todavía no se acreditó", 409));
      }

      const user = await activarMembresia({ userId: metadata.userId, membershipType: metadata.membershipType, invoice });
      res.json({ success: true, message: "Membresía activada", data: user });
    } catch (error) {
      next(error);
    }
  },

  createCheckoutMembership: async (req, res, next) => {
    const { userId } = req.params;
    const { membershipType } = req.body;

    try {
      if (!process.env.STRIPE_SECRET_KEY) {
        return next(
          new ErrorResponse(
            "STRIPE_SECRET_KEY no configurada en el entorno",
            500,
          ),
        );
      }

      if (!membershipType || !["Basic", "Premium"].includes(membershipType)) {
        return next(
          new ErrorResponse('membershipType debe ser "Basic" o "Premium"', 400),
        );
      }

      const user = await User.findByPk(userId);
      if (!user) return next(new ErrorResponse("Usuario no encontrado", 404));

      if (user.role !== "client") {
        return next(new ErrorResponse("Las membresías son solo para cuentas de cliente.", 403));
      }

      if (membresiaVigente(user)) {
        return next(
          new ErrorResponse(
            `Ya tenés el plan ${user.membershipType} hasta el ${fecha(user.membershipEndDate)} y se renueva solo cada mes.`,
            400,
          ),
        );
      }

      const linea = await lineaMembresia(membershipType);
      if (!linea) {
        return next(
          new ErrorResponse(
            `No se encontró PRICE para ${membershipType}. Revise las variables de entorno PRICE_BASIC / PRICE_PREMIUM`,
            500,
          ),
        );
      }

      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        payment_method_collection: "always",
        line_items: [linea],
        metadata: {
          userId,
          membershipPayment: "true",
          membershipType,
        },
        subscription_data: {
          metadata: {
            userId,
            membershipPayment: "true",
            membershipType,
          },
        },
        success_url: `${process.env.CLIENT_URL}/membership/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.CLIENT_URL}/membership/cancel`,
      });

      res.json({
        success: true,
        message: "Sesión de checkout creada",
        data: { url: session.url },
      });
    } catch (error) {
      next(error);
    }
  },
};

export default userController;