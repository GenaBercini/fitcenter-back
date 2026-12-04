import { Op, fn, col, where } from "sequelize";

const buscarNombreRepetido = (Model, campo, valor, excludeId) => {
  const condiciones = [
    where(fn("LOWER", fn("TRIM", col(campo))), String(valor).trim().toLowerCase()),
  ];
  if (excludeId) condiciones.push({ id: { [Op.ne]: excludeId } });
  return Model.findOne({ where: { [Op.and]: condiciones } });
};

export default buscarNombreRepetido;