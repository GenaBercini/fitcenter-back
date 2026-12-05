import User from "../models/User.js";

/* Devuelve el usuario con ese id si existe y tiene el rol indicado; si no, null.
 
    await buscarUsuarioConRol(req.body.professorId, "professor");
    await buscarUsuarioConRol(req.body.instructorId, "instructor");
 */
const buscarUsuarioConRol = async (id, rol) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const usuario = await User.findByPk(n);
  return usuario && usuario.role === rol ? usuario : null;
};

export default buscarUsuarioConRol;