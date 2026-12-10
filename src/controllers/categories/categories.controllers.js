import Category from "../../models/Category.js";
import buscarNombreRepetido from "../../utils/buscarNombreRepetido.js";
import { subirImagen, borrarImagen } from "../../utils/imagenes.js";

const responderNombreRepetido = (res, existente) =>
  res.status(409).json({
    success: false,
    msg: existente.disabled
      ? `Ya existe una categoría llamada "${existente.name}" (está deshabilitada). Podés habilitarla en lugar de crear una nueva.`
      : `Ya existe una categoría llamada "${existente.name}".`,
  });

const categoriesController = {
  getAllCategories: async (req, res, next) => {
    try {
      const allCategories = await Category.findAll(
        req.query.includeInactive === "true"
          ? {}
          : { where: { disabled: false } },
      );

      if (!allCategories) {
        return res.status(404).json({
          success: false,
          msg: "Categorías no encontradas",
        });
      }

      res.status(200).json({
        success: true,
        msg: "Todas las categorias fueron envidas",
        data: allCategories,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },
  getCategoryById: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la categoría",
        });
      }

      const category = await Category.findByPk(id, {
        where: {
          disabled: false,
        },
      });

      if (!category) {
        return res.status(404).json({
          success: false,
          msg: "Categoría no encontrada",
        });
      }

      res.status(200).json({
        success: true,
        msg: "Categoría encontrada",
        data: category,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },
  createCategory: async (req, res, next) => {
    try {

      const { name, active } = req.body;

      if (!name || !String(name).trim() || active === undefined || !req.file) {
        return res.status(400).json({
          success: false,
          msg: "Faltan campos obligatorios",
        });
      }

      const existente = await buscarNombreRepetido(Category, "name", name);
      if (existente) {
        return responderNombreRepetido(res, existente);
      }

      const img = await subirImagen(req.file, "categorias");
      const newCategory = await Category.create({
        name: String(name).trim(),
        img,
        active,
      });

      res.status(200).json({
        success: true,
        msg: "Categoría creada con éxito",
        data: newCategory,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },

  updateCategory: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { name, active, lastImg } = req.body;
      const imagen = req.file || lastImg;

      console.log(req.body);

      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la categoría",
        });
      }

      if (!name && !imagen && !active) {
        return res.status(400).json({
          success: false,
          msg: "No hay información para actualizar",
        });
      }

      const category = await Category.findByPk(id);
      if (!category) {
        return res.status(404).json({
          success: false,
          msg: "Categoría no encontrada",
        });
      }

      if (name) {
        const existente = await buscarNombreRepetido(Category, "name", name, id);
        if (existente) {
          return responderNombreRepetido(res, existente);
        }
      }

      const img = req.file ? await subirImagen(req.file, "categorias") : lastImg;
      await category.update({
        name: typeof name === "string" ? name.trim() : name,
        img,
        disabled: active,
      });

      if (req.file && lastImg) await borrarImagen(lastImg);

      res.status(200).json({
        success: true,
        msg: "Categoría actualizada correctamente",
        data: category,
      });
    } catch (error) {
      console.log(error.message);
      next(error);
    }
  },
  statusCategory: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { disabled } = req.body;

      if (!id) {
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la categoría",
        });
      }

      if (disabled === undefined) {
        return res.status(400).json({
          success: false,
          msg: "Falta el estado de la categoría",
        });
      }

      const category = await Category.findByPk(id);
      if (!category) {
        return res.status(404).json({
          success: false,
          msg: "Categoría no encontrada",
        });
      }

      await category.update({ disabled });

      res.status(200).json({
        success: true,
        msg: `Estado de la categoría actualizado a ${disabled ? "deshabilitada" : "habilitada"}`,
        data: category,
      });
    } catch (error) {
      console.error(error.message);
      next(error);
    }
  },
};

export default categoriesController;