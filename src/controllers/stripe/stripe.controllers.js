import stripe from "../../../config/stripe.js";
import ErrorResponse from "../../utils/errorConstructor.js";
import { activarMembresia } from "../../utils/membresia.js";
import { marcarCarritoPagado } from "../../utils/carrito.js";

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
        await marcarCarritoPagado(metadata.cartId, paymentIntent);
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
