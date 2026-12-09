import Subsidiary from "../../models/Subsidiary.js";

const subsidiaryController = {
  getAllSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findAll();
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Database error");
    }
  },

  getSubsidiaryById: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Subsidiary not found");
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Database error");
    }
  },

  createSubsidiary: async (req, res) => {
    try {
      const { adress, position } = req.body;
      const nueva = await Subsidiary.create({ adress, position });
      res.status(201).send(nueva);
    } catch (err) {
      res.status(500).send("Database error");
    }
  },

  updateSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Subsidiary not found");
      const { adress, position } = req.body;
      await subsidiary.update({ adress, position });
      res.send(subsidiary);
    } catch (err) {
      res.status(500).send("Database error");
    }
  },

  deleteSubsidiary: async (req, res) => {
    try {
      const subsidiary = await Subsidiary.findByPk(req.params.id);
      if (!subsidiary) return res.status(404).send("Sucursal not found");
      await subsidiary.destroy();
      res.send({ message: "Sucursal deleted", id: req.params.id });
    } catch (err) {
      res.status(500).send("Database error");
    }
  },
};

export default subsidiaryController;
