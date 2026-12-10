import stripe from "../../../config/stripe.js";
import Cart from "../../models/Cart.js";
import CartItem from "../../models/CartItem.js";
import Product from "../../models/Product.js";
import sequelize from "../../../config/database.js";
import User from "../../models/User.js";
import ErrorResponse from "../../utils/errorConstructor.js";
import MembershipPayment from "../../models/MembershipPayment.js";
import { periodoPagado } from "../../utils/membresia.js";

const stripeController = {
  stripeWebhook: async (req, res, next) => {
    const sig = req.headers["stripe-signature"];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      return next(new ErrorResponse(`Webhook Error: ${err.message}`, 400));
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const metadata = session.metadata || {};
      const paymentIntent = session.payment_intent;

      if (metadata.cartId) {
        await sequelize.transaction(async (t) => {
          const cart = await Cart.findByPk(metadata.cartId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!cart || cart.status !== "Pending") return;

          cart.status = "Paid";
          cart.paymentDate = new Date();
          cart.paymentIntentId = paymentIntent;
          await cart.save({ transaction: t });

          const items = await CartItem.findAll({ where: { cartId: cart.id }, transaction: t });
          for (const item of items) {
            const product = await Product.findByPk(item.productId, { transaction: t, lock: t.LOCK.UPDATE });
            if (!product) continue;
            product.stock = Math.max(0, product.stock - item.quantity);
            await product.save({ transaction: t });
          }
        });
      }

      if (session.mode === "payment" && metadata.membershipPayment === "true" && metadata.userId) {
        await sequelize.transaction(async (t) => {
          const [, nuevo] = await MembershipPayment.findOrCreate({
            where: { stripeInvoiceId: session.id },
            defaults: {
              userId: Number(metadata.userId),
              membershipType: metadata.membershipType,
              amount: session.amount_total || 0,
              currency: session.currency || "usd",
              status: "Paid",
              paymentDate: new Date(),
              paymentIntentId: typeof paymentIntent === "string" ? paymentIntent : paymentIntent?.id || null,
            },
            transaction: t,
          });
          if (!nuevo) return;

          const user = await User.findByPk(metadata.userId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!user) return;
          await user.update(
            { membershipType: metadata.membershipType, ...periodoPagado(user, metadata.membershipType) },
            { transaction: t },
          );
        });
      }
    }

    if (event.type === "invoice.payment_succeeded" && event.data.object.subscription) {
      const invoice = event.data.object;

      const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
      const metadata = subscription.metadata || {};

      if (metadata.membershipPayment === "true" && metadata.userId) {
        const user = await User.findByPk(metadata.userId);

        if (user) {
          const startDate = new Date();
          const endDate = new Date();
          endDate.setDate(startDate.getDate() + 30);

          user.membershipType = metadata.membershipType;
          user.membershipStartDate = startDate;
          user.membershipEndDate = endDate;

          await user.save();

          await MembershipPayment.findOrCreate({
            where: { stripeInvoiceId: invoice.id },
            defaults: {
              userId: Number(metadata.userId),
              membershipType: metadata.membershipType,
              amount: invoice.amount_paid || 0,
              currency: invoice.currency || "ars",
              status: "Paid",
              paymentDate: new Date(invoice.status_transitions?.paid_at
                ? invoice.status_transitions.paid_at * 1000
                : Date.now()),
              paymentIntentId:
                typeof invoice.payment_intent === "string"
                  ? invoice.payment_intent
                  : invoice.payment_intent?.id || null,
            },
          });
        }
      }
    }

    res.json({
      success: true,
      message: "Webhook recibido"
    });
  },
};

export default stripeController;
