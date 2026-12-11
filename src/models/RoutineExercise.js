import { DataTypes } from "sequelize";
import sequelize from "../../config/database.js";

const RoutineExercise = sequelize.define(
  "RoutineExercise",
  {
    routineId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
    },
    exerciseId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
    },
  },
  {
    tableName: "RoutineExercises",
  }
);

export default RoutineExercise;