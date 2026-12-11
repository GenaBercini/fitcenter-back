import Exercise from "../models/Exercise.js";
import Routine from "../models/Routine.js";
import User from "../models/User.js";

const exercises = [
  { name: "Sentadilla con peso corporal", typeEx: "Piernas", routines: ["Principiantes"] },
  { name: "Flexiones de brazos", typeEx: "Pecho", routines: ["Principiantes", "Cardio y resistencia"] },
  { name: "Plancha", typeEx: "Core", routines: ["Principiantes", "Cardio y resistencia"] },
  { name: "Bicicleta fija", typeEx: "Cardio", routines: ["Principiantes"] },

  { name: "Sentadilla con barra", typeEx: "Piernas", routines: ["Fuerza", "Hipertrofia"] },
  { name: "Peso muerto", typeEx: "Espalda", routines: ["Fuerza"] },
  { name: "Press de banca", typeEx: "Pecho", routines: ["Fuerza", "Hipertrofia"] },
  { name: "Press militar", typeEx: "Hombros", routines: ["Fuerza"] },

  { name: "Remo con barra", typeEx: "Espalda", routines: ["Hipertrofia"] },
  { name: "Zancadas con mancuernas", typeEx: "Piernas", routines: ["Hipertrofia"] },
  { name: "Curl de bíceps", typeEx: "Brazos", routines: ["Hipertrofia"] },
  { name: "Fondos en paralelas", typeEx: "Brazos", routines: ["Hipertrofia"] },

  { name: "Cinta de correr", typeEx: "Cardio", routines: ["Cardio y resistencia"] },
  { name: "Burpees", typeEx: "Cardio", routines: ["Cardio y resistencia"] },
  { name: "Salto a la soga", typeEx: "Cardio", routines: ["Cardio y resistencia"] },

  { name: "Dominadas", typeEx: "Espalda", routines: [] },
  { name: "Abdominales crunch", typeEx: "Core", routines: [] },
];

const seedExercises = async () => {
  const professor = await User.findOne({ where: { role: "professor" } });
  if (!professor) {
    console.log("❌ No hay ningún usuario con rol professor: no se crearon ejercicios.");
    return;
  }

  for (const { routines: nombresRutinas, ...data } of exercises) {
    const [exercise, created] = await Exercise.findOrCreate({
      where: { name: data.name },
      defaults: { ...data, professorId: professor.id },
    });

    console.log(
      created
        ? `🏋️ Ejercicio creado: ${exercise.name}`
        : `✅ Ejercicio ya existía: ${exercise.name}`
    );

    const rutinas = [];
    for (const nombre of nombresRutinas) {
      const routine = await Routine.findOne({ where: { typeRoutine: nombre } });
      if (routine) rutinas.push(routine);
      else console.log(`⚠️ No se encontró la rutina "${nombre}": ${data.name} no se agregó ahí.`);
    }
    // addRoutines no duplica: si el ejercicio ya estaba en esa rutina, lo deja como está
    if (rutinas.length) await exercise.addRoutines(rutinas);
  }
};

export default seedExercises;