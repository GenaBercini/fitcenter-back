import User from "../models/User.js";
import MembershipPayment from "../models/MembershipPayment.js";
import Membership from "../models/Membership.js";
import sequelize from "../../config/database.js";
import stripe from "../../config/stripe.js";

export const membresiaVigente = (user, ahora = new Date()) =>
  ["Basic", "Premium"].includes(user.membershipType) &&
  !!user.membershipEndDate &&
  new Date(user.membershipEndDate) > ahora;

export const fecha = (d) => new Date(d).toLocaleDateString("es-AR");

// El precio sale de la tabla de membresías (lo edita el admin). Si en el .env hay un precio de Stripe (price_...), manda ese.
const precioDelEnv = (membershipType) =>
  String((membershipType === "Basic" ? process.env.PRICE_BASIC : process.env.PRICE_PREMIUM) || "").trim();

export const montoMembresia = async (membershipType) => {
  const env = precioDelEnv(membershipType);
  if (env.startsWith("price_")) return (await stripe.prices.retrieve(env)).unit_amount / 100;
  const plan = await Membership.findOne({ where: { type: membershipType, disabled: false } });
  if (plan) return plan.monthly_price;
  return Number(env) > 0 ? Number(env) : null;
};

export const lineaMembresia = async (membershipType) => {
  const env = precioDelEnv(membershipType);
  if (env.startsWith("price_")) return { price: env, quantity: 1 };
  const monto = await montoMembresia(membershipType);
  if (!(monto > 0)) return null;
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
      { membershipType, membershipStartDate: inicio, membershipEndDate: fin, membershipCancelled: false },
      { transaction: t },
    );
    return user;
  });
