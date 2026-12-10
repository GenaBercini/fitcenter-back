import { supabase } from "../../config/supabase.config.js";
import User from "../models/User.js";
import ErrorResponse from "../utils/errorConstructor.js";

const leerToken = (req) => {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return req.cookies?.["sb-access-token"] || null;
};

export const MENSAJE_PENDIENTE =
  "Tu cuenta está pendiente de aprobación. Un administrador tiene que habilitarla para que puedas entrar.";

export const usuarioDelToken = async (req) => {
  const token = leerToken(req);
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return User.findOne({ where: { uid: data.user.id } });
};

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
    if (!user.approved) return next(new ErrorResponse(MENSAJE_PENDIENTE, 403));

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(new ErrorResponse("Tenés que iniciar sesión", 401));
    if (!roles.includes(req.user.role)) {
      return next(new ErrorResponse("No tenés permiso para hacer esto", 403));
    }
    next();
  };

export const esDuenioOAdmin = (req, userId) =>
  req.user?.role === "admin" || String(req.user?.id) === String(userId);

export const requireSelfOrAdmin =
  (param = "userId") =>
  (req, res, next) => {
    if (!esDuenioOAdmin(req, req.params[param])) {
      return next(new ErrorResponse("No tenés permiso para ver o cambiar datos de otro usuario", 403));
    }
    next();
  };

export const soloAdmin = [requireAuth, requireRole("admin")];
