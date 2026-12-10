import User from "../models/User.js";
import MembershipPayment from "../models/MembershipPayment.js";
import sequelize from "../../config/database.js";
import stripe from "../../config/stripe.js";

export const membresiaVigente = (user, ahora = new Date()) =>
  ["Basic", "Premium"].includes(user.membershipType) &&
  !!user.membershipEndDate &&
  new Date(user.membershipEndDate) > ahora;

export const fecha = (d) => new Date(d).toLocaleDateString("es-AR");

// PRICE_BASIC / PRICE_PREMIUM puede ser el id de un precio de Stripe (price_...) o directamente el monto mensual en dólares
export const lineaMembresia = (membershipType) => {
  const valor = String((membershipType === "Basic" ? process.env.PRICE_BASIC : process.env.PRICE_PREMIUM) || "").trim();
  if (valor.startsWith("price_")) return { price: valor, quantity: 1 };
  const monto = Number(valor);
  if (!valor || !(monto > 0)) return null;
  return {
    price_data: {
      currency: "usd",
      unit_amount: Math.round(monto * 100),
      recurring: { interval: "month" },
      product_data: { name: `Membresía ${membershipType}` },
    },
    quantity: 1,
  };
};

export const montoMembresia = async (membershipType) => {
  const linea = lineaMembresia(membershipType);
  if (!linea) return null;
  if (linea.price_data) return linea.price_data.unit_amount / 100;
  const precio = await stripe.prices.retrieve(linea.price);
  return precio.unit_amount / 100;
};

// La usan el webhook y la pantalla de pago exitoso: la factura se registra una sola vez
export const activarMembresia = async ({ userId, membershipType, invoice }) =>
  sequelize.transaction(async (t) => {
    const [, nuevo] = await MembershipPayment.findOrCreate({
      where: { stripeInvoiceId: invoice.id },
      defaults: {
        userId: Number(userId),
        membershipType,
        amount: invoice.amount_paid || 0,
        currency: invoice.currency || "usd",
        status: "Paid",
        paymentDate: new Date(invoice.status_transitions?.paid_at ? invoice.status_transitions.paid_at * 1000 : Date.now()),
        paymentIntentId:
          typeof invoice.payment_intent === "string" ? invoice.payment_intent : invoice.payment_intent?.id || null,
      },
      transaction: t,
    });
    const user = await User.findByPk(userId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!nuevo || !user) return user;

    const inicio = new Date();
    const fin = new Date(inicio);
    fin.setDate(fin.getDate() + 30);
    await user.update(
      { membershipType, membershipStartDate: inicio, membershipEndDate: fin },
      { transaction: t },
    );
    return user;
  });
