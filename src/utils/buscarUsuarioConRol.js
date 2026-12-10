import User from "../models/User.js";

const buscarUsuarioConRol = async (id, rol) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const usuario = await User.findByPk(n);
  return usuario && usuario.role === rol && !usuario.disabled && usuario.approved ? usuario : null;
};

export default buscarUsuarioConRol;