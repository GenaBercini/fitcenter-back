import { supabase } from "../../config/supabase.config.js";
import User from "../models/User.js";
import ErrorResponse from "../utils/errorConstructor.js";

/*
 * Middlewares de autenticación y permisos.
 *
 * El front manda el token de Supabase en el header "Authorization: Bearer <token>"
 * (lo agrega solo, ver src/config/api.js del front). También se acepta la cookie
 * "sb-access-token" que deja el login.
 */

const leerToken = (req) => {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return req.cookies?.["sb-access-token"] || null;
};

// Exige sesión iniciada: valida el token con Supabase y deja el usuario en req.user
export const requireAuth = async (req, res, next) => {
  try {
    const token = leerToken(req);
    if (!token) return next(new ErrorResponse("Tenés que iniciar sesión", 401));

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return next(new ErrorResponse("Tu sesión venció. Iniciá sesión de nuevo.", 401));
    }

    const user = await User.findOne({ where: { uid: data.user.id } });
    if (!user) return next(new ErrorResponse("Usuario no encontrado", 401));

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

// Exige uno de los roles indicados (usar después de requireAuth)
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(new ErrorResponse("Tenés que iniciar sesión", 401));
    if (!roles.includes(req.user.role)) {
      return next(new ErrorResponse("No tenés permiso para hacer esto", 403));
    }
    next();
  };

// true si el usuario logueado es admin o es el dueño del id indicado
export const esDuenioOAdmin = (req, userId) =>
  req.user?.role === "admin" || String(req.user?.id) === String(userId);

// Exige que el :param de la URL sea el id del usuario logueado (o que sea admin)
export const requireSelfOrAdmin =
  (param = "userId") =>
  (req, res, next) => {
    if (!esDuenioOAdmin(req, req.params[param])) {
      return next(new ErrorResponse("No tenés permiso para ver o cambiar datos de otro usuario", 403));
    }
    next();
  };

// Atajos para las rutas
export const soloAdmin = [requireAuth, requireRole("admin")];
