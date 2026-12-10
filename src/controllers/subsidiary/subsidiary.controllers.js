import Subsidiary from "../../models/Subsidiary.js";

const subsidiaryController = {
  getAllSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findAll();
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Error en la base de datos");
    }
  },

  getSubsidiaryById: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Sucursal no encontrada");
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Error en la base de datos");
    }
  },

  createSubsidiary: async (req, res) => {
    try {
      const { adress, position } = req.body;
      const nueva = await Subsidiary.create({ adress, position });
      res.status(201).send(nueva);
    } catch (err) {
      res.status(500).send("Error en la base de datos");
    }
  },

  updateSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Sucursal no encontrada");
      const { adress, position } = req.body;
      await subsidiary.update({ adress, position });
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Error en la base de datos");
    }
  },

  deleteSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Sucursal no encontrada");
      await subsidiary.destroy();
      res.send({ message: "Sucursal eliminada", id: req.params.id });
    } catch (err) {
      res.status(500).send("Error en la base de datos");
    }
  },
};

export default subsidiaryController;
