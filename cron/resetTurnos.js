import cron from "node-cron";
import Schedule from "../src/models/Schedule.js";
import Inscription from "../src/models/Inscription.js";

//  CRON: se ejecuta todos los domingos a las 12 PM (hora del servidor)
cron.schedule("0 12 * * 0", async () => {
  try {
    const deletedCount = await Inscription.destroy({
      where: { type: "schedule" },
    });

    const schedules = await Schedule.findAll();

    for (const schedule of schedules) {
      const newCapacity =
        schedule.maxCapacity != null ? schedule.maxCapacity : schedule.capacity;

      schedule.capacity = newCapacity;
      await schedule.save();
    }

    console.log(" Cupos de turnos reiniciados correctamente.");
    console.log(" Reinicio semanal completado.");
  } catch (error) {
    console.error("Error en el reinicio automático de turnos:", error);
  }
});

// El vencimiento de membresías está en src/utils/membershipExpiration.js
