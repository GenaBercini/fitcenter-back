import Cart from "../../models/Cart.js";
import CartItem from "../../models/CartItem.js";
import Product from "../../models/Product.js";
import User from "../../models/User.js";
import { calculateCartTotal } from "../../utils/calculateCartTotal.js";
import { marcarCarritoPagado } from "../../utils/carrito.js";
import ErrorResponse from "../../utils/errorConstructor.js";
import stripe from "../../../config/stripe.js";
import { fn, col, literal } from "sequelize";
import MembershipPayment from "../../models/MembershipPayment.js";
import { esDuenioOAdmin } from "../../middlewares/auth.js";
import sequelize from "../../../config/database.js";

const cartController = {
  getAllCarts: async (req, res, next) => {
    try {
      const { userId } = req.params;
      if (!userId) {
        return next(new ErrorResponse("ID de usuario no proporcionado", 400));
      }
      const user = await User.findByPk(userId);
      if (!user) {
        return next(new ErrorResponse("Usuario no encontrado", 404));
      }
      const carts = await Cart.findAll({
        where: { userId },
        include: {
          model: CartItem,
          as: "items",
          include: { model: Product, as: "product" },
        },
      });
      const membershipPayments = await MembershipPayment.findAll({
        where: { userId },
        order: [["paymentDate", "DESC"]],
      });

      res.status(200).json({
        success: true,
        msg: "Carritos obteniendo con exito",
        data: [
          ...carts,
          ...membershipPayments.map((payment) => ({
            id: `membership-${payment.id}`,
            type: "membership",
            membershipType: payment.membershipType,
            total: payment.amount / 100,
            status: payment.status,
            paymentDate: payment.paymentDate,
            createdAt: payment.createdAt,
            items: [],
          })),
        ].sort(
          (first, second) =>
            new Date(second.paymentDate || second.createdAt) -
            new Date(first.paymentDate || first.createdAt),
        ),
      });
    } catch (error) {
      next(error);
    }
  },
  getOrCreateActiveCart: async (req, res, next) => {
    try {
      const { userId } = req.params;
      if (!userId) {
        return next(new ErrorResponse("ID de usuario no proporcionado", 400));
      }
      let user = await User.findByPk(userId);
      if (!user) {
        return next(new ErrorResponse("Usuario no encontrado", 404));
      }
      let cart = await Cart.findOne({
        where: { userId, status: "Open" },
        include: {
          model: CartItem,
          include: { model: Product, as: "product" },
          as: "items",
        },
      });
      if (!cart) {
        cart = await Cart.create({ userId: userId });
      }
      res.status(201).json({
        success: true,
        msg: "Carrito obtenido",
        data: cart,
      });
    } catch (error) {
      next(error);
    }
  },
  getBestSeller: async (req, res, next) => {
  try {
    const bestSellers = await CartItem.findAll({
      attributes: [
        "productId",
        [fn("SUM", col("quantity")), "totalSold"],
      ],
      include: [
        {
          model: Product,
          as: "product",
          attributes: ["name", "price", "img"],
        },
        {
          model: Cart,
          as: "cart",
          attributes: [],
          where: { status: "Paid" },
          required: true,
        },
      ],
      group: ["productId", "product.id"],
      order: [[literal(`"totalSold"`), "DESC"]], // con comillas: Postgres pasa a minúsculas los nombres sin comillas
      limit: 4,
    });

    res.status(200).json({
      success: true,
      message: "Productos más vendidos obtenidos",
      data: bestSellers,
    });
  } catch (err) {
    next(err);
  }
},
  addToCart: async (req, res, next) => {
    const { idCart } = req.params;
    const { productId } = req.body;
    const cantidad = Number(req.body.quantity ?? 1);

    try {
      if (!Number.isInteger(cantidad) || cantidad < 1) {
        return next(new ErrorResponse("La cantidad tiene que ser un número entero mayor a 0", 400));
      }
      const [product, cart] = await Promise.all([Product.findByPk(productId), Cart.findByPk(idCart)]);
      if (!product) {
        return next(new ErrorResponse("Producto no encontrado", 404));
      }
      if (!cart) {
        return next(new ErrorResponse("Carrito no encontrado", 404));
      }
      if (!esDuenioOAdmin(req, cart.userId)) {
        return next(new ErrorResponse("Ese carrito no es tuyo", 403));
      }

      if (cart.status !== "Open") {
        return next(new ErrorResponse("Ese carrito ya no está abierto", 400));
      }
      if (product.disabled) {
        return next(new ErrorResponse("Ese producto no está disponible", 400));
      }

      let item = await CartItem.findOne({
        where: { cartId: cart.id, productId },
      });

      const cantidadEnCarrito = item ? item.quantity : 0;
      if (cantidadEnCarrito + cantidad > product.stock) {
        return next(
          new ErrorResponse(
            product.stock > 0
              ? `No hay más stock de ${product.name} (quedan ${product.stock})`
              : `${product.name} está sin stock`,
            400,
          ),
        );
      }

      if (item) {
        item.quantity += cantidad;
        item.subtotal = item.quantity * product.price;
        await item.save();
      } else {
        await CartItem.create({
          cartId: cart.id,
          productId,
          quantity: cantidad,
          subtotal: cantidad * product.price,
        });
      }

      await calculateCartTotal(cart.id);

      const updated = await Cart.findByPk(cart.id, {
        include: [
          {
            model: CartItem,
            include: { model: Product, as: "product" },
            as: "items",
          },
        ],
      });

      res.status(201).json({
        success: true,
        msg: "Producto agregado al carrito",
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  },

  removeFromCart: async (req, res, next) => {
    try {
      const { idCart } = req.params;
      const { productId, removeAll } = req.body;

      const cart = await Cart.findByPk(idCart, {
        include: { model: CartItem, as: "items" },
      });

      if (!cart) {
        return next(new ErrorResponse("Carrito no encontrado", 404));
      }
      if (!esDuenioOAdmin(req, cart.userId)) {
        return next(new ErrorResponse("Ese carrito no es tuyo", 403));
      }

      if (cart.status !== "Open") {
        return next(new ErrorResponse("No hay carrito activo", 404));
      }

      const product = await Product.findByPk(productId);

      if (!product) {
        return next(new ErrorResponse("Producto no encontrado", 404));
      }

      const item = await CartItem.findOne({
        where: { cartId: cart.id, productId },
      });

      if (!item) {
        return next(
          new ErrorResponse("Producto no encontrado en el carrito", 404)
        );
      }

      if (removeAll || item.quantity <= 1) {
        await item.destroy();
      } else {
        if (item.quantity > 1) {
          item.quantity -= 1;
          item.subtotal = product.price * item.quantity;
          await item.save();
        } else {
          await item.destroy();
        }
      }


      await calculateCartTotal(cart.id);
      const updated = await Cart.findByPk(cart.id, {
        include: { model: CartItem, as: "items" },
      });
      res.status(201).json({
        success: true,
        msg: "Producto agregado al carrito",
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  createCheckoutCart: async (req, res, next) => {
    const { userId } = req.params;
    const { cartId } = req.body;

    try {
      const cart = await Cart.findOne({
        where: {
          id: cartId,
          userId,
          status: "Open",
        },
        include: [
          {
            model: CartItem,
            include: { model: Product, as: "product" },
            as: "items",
          },
        ],
      });

      if (!cart) return next(new ErrorResponse("Carrito no encontrado", 404));

      if (cart.items.length === 0)
        return next(new ErrorResponse("El carrito está vacío", 400));

      const sinStock = cart.items.find(
        (item) => !item.product || item.product.disabled || item.quantity > item.product.stock,
      );
      if (sinStock) {
        const nombre = sinStock.product?.name || "un producto";
        return next(
          new ErrorResponse(
            `No hay stock suficiente de ${nombre}. Ajustá la cantidad en el carrito.`,
            400,
          ),
        );
      }

      const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        mode: "payment",
        line_items: cart.items.map((item) => ({
          price_data: {
            currency: "usd",
            product_data: { name: item.product.name },
            unit_amount: Math.round(item.product.price * 100),
          },
          quantity: item.quantity,
        })),
        metadata: { cartId: cart.id, userId },
        success_url: `${process.env.CLIENT_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.CLIENT_URL}/checkout/cancel`,
      });

      cart.status = "Pending";
      await cart.save();

      res.json({
        success: true,
        message: "Sesión de checkout creada",
        data: { url: session.url },
      });
    } catch (error) {
      next(error);
    }
  },

  confirmCheckout: async (req, res, next) => {
    try {
      const { sessionId } = req.body;
      if (!sessionId) return next(new ErrorResponse("Falta el id de la sesión de pago", 400));

      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const cartId = session.metadata?.cartId;
      if (!cartId || session.metadata?.userId !== String(req.user.id)) {
        return next(new ErrorResponse("Ese pago no es tuyo", 403));
      }
      if (session.payment_status !== "paid") {
        return next(new ErrorResponse("El pago todavía no se acreditó", 409));
      }

      const cart = await marcarCarritoPagado(cartId, session.payment_intent);
      res.json({ success: true, message: "Compra confirmada", data: cart });
    } catch (error) {
      next(error);
    }
  },

  cancelCheckout: async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pendiente = await Cart.findOne({
        where: { userId, status: "Pending" },
        order: [["updatedAt", "DESC"]],
      });
      if (!pendiente) {
        return res.json({ success: true, msg: "No había un pago pendiente" });
      }

      const abierto = await Cart.findOne({
        where: { userId, status: "Open" },
        include: { model: CartItem, as: "items" },
      });
      if (abierto && abierto.items.length > 0) {
        return res.json({ success: true, msg: "Ya tenés otro carrito abierto" });
      }

      await sequelize.transaction(async (t) => {
        if (abierto) await abierto.destroy({ transaction: t });
        pendiente.status = "Open";
        await pendiente.save({ transaction: t });
      });

      res.json({ success: true, msg: "El carrito volvió a quedar abierto", data: pendiente });
    } catch (error) {
      next(error);
    }
  },
};

export default cartController;
