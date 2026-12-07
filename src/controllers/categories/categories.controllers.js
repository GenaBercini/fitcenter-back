import Category from "../../models/Category.js";
import fs from "fs";
import path from "path";
import buscarNombreRepetido from "../../utils/buscarNombreRepetido.js";

// Multer guarda la imagen en uploads/ antes de que corra el controlador.
// Si la categoría no se llega a guardar, hay que borrarla para no dejar archivos sueltos.
const removeUploadedFile = async (file) => {
  if (!file) return;
  try {
    await fs.promises.unlink(file.path);
  } catch (err) {
    console.error("No se pudo borrar la imagen subida:", err.message);
  }
};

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
      console.log("req.body", req.body);
      console.log("req.files", req.file);

      const { name, active } = req.body;

      // Antes se leía req.file.filename acá arriba y, si no venía imagen,
      // el servidor se rompía con un 500 en vez de avisar que faltaba
      if (!name || !String(name).trim() || active === undefined || !req.file) {
        await removeUploadedFile(req.file);
        return res.status(400).json({
          success: false,
          msg: "Faltan campos obligatorios",
        });
      }
      const { filename } = req.file;

      const existente = await buscarNombreRepetido(Category, "name", name);
      if (existente) {
        await removeUploadedFile(req.file);
        return responderNombreRepetido(res, existente);
      }

      const newCategory = await Category.create({
        name: String(name).trim(),
        img: filename,
        active,
      });

      res.status(200).json({
        success: true,
        msg: "Categoría creada con éxito",
        data: newCategory,
      });
    } catch (error) {
      await removeUploadedFile(req.file);
      console.log(error.message);
      next(error);
    }
  },

  updateCategory: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { name, active, lastImg } = req.body;
      const filename = req.file ? req.file.filename : lastImg;

      console.log(req.body);

      if (!id) {
        await removeUploadedFile(req.file);
        return res.status(400).json({
          success: false,
          msg: "Falta el ID de la categoría",
        });
      }

      if (!name && !filename && !active) {
        await removeUploadedFile(req.file);
        return res.status(400).json({
          success: false,
          msg: "No hay información para actualizar",
        });
      }

      const category = await Category.findByPk(id);
      if (!category) {
        await removeUploadedFile(req.file);
        return res.status(404).json({
          success: false,
          msg: "Categoría no encontrada",
        });
      }

      if (name) {
        const existente = await buscarNombreRepetido(Category, "name", name, id);
        if (existente) {
          await removeUploadedFile(req.file);
          return responderNombreRepetido(res, existente);
        }
      }

      await category.update({
        name: typeof name === "string" ? name.trim() : name,
        img: filename,
        disabled: active,
      });

      // Recién ahora que la categoría se guardó, se borra la imagen anterior
      // (antes se borraba al principio, aunque después la edición fallara)
      if (filename != null && lastImg && lastImg != filename) {
        const filePath = path.join("uploads", lastImg);

        fs.access(filePath, fs.constants.F_OK, (err) => {
          if (!err) {
            fs.unlink(filePath, (err) => {
              if (err) console.error("Error al borrar imagen antigua:", err);
              else console.log("Imagen anterior eliminada:", lastImg);
            });
          }
        });
      }

      res.status(200).json({
        success: true,
        msg: "Categoría actualizada correctamente",
        data: category,
      });
    } catch (error) {
      await removeUploadedFile(req.file);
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