import { DataTypes, Op } from "sequelize";
import sequelize from "../../config/database.js";
import Routine from "./Routine.js";
import RoutineExercise from "./RoutineExercise.js";
import User from "./User.js";

const Exercise = sequelize.define(
  "Exercise",
  {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    typeEx: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    disabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {}
);

// Un mismo ejercicio puede estar en muchas rutinas, y una rutina tiene muchos ejercicios
Routine.belongsToMany(Exercise, {
  through: RoutineExercise,
  foreignKey: "routineId",
  otherKey: "exerciseId",
  as: "exercises",
});
Exercise.belongsToMany(Routine, {
  through: RoutineExercise,
  foreignKey: "exerciseId",
  otherKey: "routineId",
  as: "routines",
});
Exercise.belongsTo(User, { foreignKey: "professorId", as: "professor" });

let vinculosViejos = [];

sequelize.addHook("beforeBulkSync", async () => {
  const qi = sequelize.getQueryInterface();
  const tabla = Exercise.getTableName();
  try {
    const columnas = await qi.describeTable(tabla);
    if (!columnas.routineId) return;
    vinculosViejos = await qi.select(null, tabla, {
      attributes: ["id", "routineId"],
      where: { routineId: { [Op.ne]: null } },
    });
  } catch {
  }
});

sequelize.addHook("afterBulkSync", async () => {
  if (!vinculosViejos.length) return;
  const rutinas = new Set((await Routine.findAll({ attributes: ["id"] })).map((r) => r.id));
  const filas = vinculosViejos
    .filter((v) => rutinas.has(v.routineId))
    .map((v) => ({ exerciseId: v.id, routineId: v.routineId }));
  vinculosViejos = [];
  if (!filas.length) return;
  await RoutineExercise.bulkCreate(filas, { ignoreDuplicates: true });
  console.log(`🔗 ${filas.length} ejercicios pasados a la relación nueva con rutinas`);
});

export default Exercise;