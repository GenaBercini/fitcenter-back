import stripe from "../../../config/stripe.js";
import Cart from "../../models/Cart.js";
import CartItem from "../../models/CartItem.js";
import Product from "../../models/Product.js";
import sequelize from "../../../config/database.js";
import User from "../../models/User.js";
import ErrorResponse from "../../utils/errorConstructor.js";
import { activarMembresia } from "../../utils/membresia.js";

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
    }

    if (event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object;

      const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
      const metadata = subscription.metadata || {};

      if (metadata.membershipPayment === "true" && metadata.userId) {
        await activarMembresia({ userId: metadata.userId, membershipType: metadata.membershipType, invoice });
      }
    }

    res.json({
      success: true,
      message: "Webhook recibido"
    });
  },
};

export default stripeController;
