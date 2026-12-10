import sequelize from "../../config/database.js";
import Cart from "../models/Cart.js";
import CartItem from "../models/CartItem.js";
import Product from "../models/Product.js";

// La usan el webhook y la página de éxito: el estado "Pending" hace que el stock se descuente una sola vez
export const marcarCarritoPagado = (cartId, paymentIntent) =>
  sequelize.transaction(async (t) => {
    const cart = await Cart.findByPk(cartId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!cart || cart.status !== "Pending") return cart;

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
    return cart;
  });
