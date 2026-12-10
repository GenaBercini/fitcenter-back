import cron from "node-cron";
import User from "../models/User.js";
import { Op } from "sequelize";

export const vencerMembresias = async () => {
  console.log("⏳ Verificando membresías vencidas...");

  const now = new Date();

  const expiredUsers = await User.findAll({
    where: {
      membershipType: { [Op.in]: ["Basic", "Premium"] },
      membershipEndDate: { [Op.lt]: now },
    },
  });

  for (const user of expiredUsers) {
    user.membershipType = "Guest";
    user.membershipStartDate = null;
    user.membershipEndDate = null;
    user.membershipCancelled = false;
    await user.save();

    console.log(`Usuario ${user.email} pasó a Guest (membresía vencida)`);
  }

  console.log(`✅ Revisión de membresías completada (${expiredUsers.length} vencidas)`);
};

const membershipExpiration = () => {
  cron.schedule("0 0 * * *", async () => {
    try {
      await vencerMembresias();
    } catch (error) {
      console.error("❌ Error en el cron de membresías:", error);
    }
  });
};

export default membershipExpiration;
