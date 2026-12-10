import Membership from "../../models/Membership.js";
import buscarNombreRepetido from "../../utils/buscarNombreRepetido.js";

const responderTipoRepetido = (res, existente) =>
  res.status(409).json({
    success: false,
    message: `Ya existe una membresía llamada "${existente.type}".`,
  });

const leerPrecio = (body) => body.monthly_price ?? body.price;

const membershipsController = {
  createMembership: async (req, res) => {
    try {
      const { type } = req.body;
      const monthly_price = leerPrecio(req.body);

      if (!type || !String(type).trim() || monthly_price == null || monthly_price === "") {
        return res
          .status(400)
          .json({ success: false, message: "Faltan campos obligatorios" });
      }

      const existente = await buscarNombreRepetido(Membership, "type", type);
      if (existente) return responderTipoRepetido(res, existente);

      const newMembership = await Membership.create({
        type: String(type).trim(),
        monthly_price,
      });

      res.status(201).json(newMembership);
    } catch (error) {
      res.status(500).json({ message: "Error al crear la membresía", error });
    }
  },

  getAllMemberships: async (req, res) => {
    try {
      const memberships = await Membership.findAll(
        req.query.includeInactive === "true"
          ? {}
          : { where: { disabled: false } },
      );
      res.json(memberships);
    } catch (error) {
      res.status(500).json({ message: "Error al obtener las membresías", error });
    }
  },

  getMembershipById: async (req, res) => {
    try {
      const { id } = req.params;
      const membership = await Membership.findByPk(id);
      if (!membership)
        return res.status(404).json({ message: "Membresía no encontrada" });

      res.json(membership);
    } catch (error) {
      res.status(500).json({ message: "Error al obtener la membresía", error });
    }
  },

  updateMembership: async (req, res) => {
    try {
      const { id } = req.params;
      const { type } = req.body;
      const monthly_price = leerPrecio(req.body);

      const membership = await Membership.findByPk(id);
      if (!membership)
        return res.status(404).json({ message: "Membresía no encontrada" });

      if (type) {
        const existente = await buscarNombreRepetido(Membership, "type", type, id);
        if (existente) return responderTipoRepetido(res, existente);
      }

      const cambios = {};
      if (type !== undefined) cambios.type = String(type).trim();
      if (monthly_price !== undefined) cambios.monthly_price = monthly_price;

      await membership.update(cambios);
      res.json({ message: "Membresía actualizada", membership });
    } catch (error) {
      res.status(500).json({ message: "Error al actualizar la membresía", error });
    }
  },

  deleteMembership: async (req, res) => {
    try {
      const { id } = req.params;
      const membership = await Membership.findByPk(id);
      if (!membership)
        return res.status(404).json({ message: "Membresía no encontrada" });

      await membership.destroy();
      res.json({ message: "Membresía eliminada" });
    } catch (error) {
      res.status(500).json({ message: "Error al eliminar la membresía", error });
    }
  },

  statusMembership: async (req, res) => {
    try {
      const { disabled } = req.body;
      if (typeof disabled !== "boolean") {
        return res.status(400).json({ message: "disabled debe ser booleano" });
      }
      const membership = await Membership.findByPk(req.params.id);
      if (!membership) {
        return res.status(404).json({ message: "Membresía no encontrada" });
      }
      await membership.update({ disabled });
      res.json({ message: "Estado de la membresía actualizado", membership });
    } catch (error) {
      res.status(500).json({ message: "Error al actualizar el estado de la membresía", error });
    }
  },
};

export default membershipsController;