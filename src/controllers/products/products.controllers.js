import Product from "../../models/Product.js";
import Category from "../../models/Category.js";
import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import buscarNombreRepetido from "../../utils/buscarNombreRepetido.js";

// Multer guarda la imagen en uploads/ antes de que corra el controlador
// Si el producto no se llega a crear, hay que borrarla para no dejar archivos sueltos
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
            ? `Ya existe un producto llamado "${existente.name}" (está deshabilitado). Podés habilitarlo en lugar de crear uno nuevo.`
            : `Ya existe un producto llamado "${existente.name}".`,
    });

const productsController = {
    getAllProducts: async (req, res, next) => {
        try {
            const allProducts = await Product.findAll({
                where: {
                    stock: { [Op.gte]: 1 },
                    ...(req.query.includeInactive === "true" ? {} : { disabled: false }),
                },
                include: [{
                    model: Category,
                    attributes: ['id', 'name'],
                    as: 'category'
                }]
            });

            if (!allProducts.length) {
                return res.status(404).json({
                    success: false,
                    msg: "No se encontraron productos"
                });
            }

            res.status(200).json({
                success: true,
                msg: "Todos los productos fueron enviados",
                data: allProducts
            });
        } catch (error) {
            console.error(error.message);
            next(error);
        }
    },
    getProductById: async (req, res, next) => {
       try {
            const { id } = req.params;
            const product = await Product.findByPk(id,{
                where: {
                    disabled: false,
                    stock: { [Op.gte]: 1 } // Stock mayor o igual a 1
                },
                include: [{
                    model: Category,
                    attributes: ['id', 'name'],
                    as: 'category'
                }]
            });

            if (!product) {
                return res.status(404).json({
                    success: false,
                    msg: "Producto no encontrado"
                });
            }

            res.status(200).json({
                success: true,
                msg: "Producto encontrado",
                data: product
            });
        } catch (error) {
            console.error(error.message);
            next(error);
        }
    },
    updateProduct: async (req, res, next) => {
        try {
            const { id } = req.params;
            const { name, price, description, stock, active, categoryId, lastImg } = req.body;
            const filename = req.file ? req.file.filename : lastImg;

            if (!id) {
                await removeUploadedFile(req.file);
                return res.status(400).json({
                    success: false,
                    msg: "Falta el ID del producto"
                });
            }

            const product = await Product.findByPk(id);
            if (!product) {
                await removeUploadedFile(req.file);
                return res.status(404).json({
                    success: false,
                    msg: "Producto no encontrado"
                });
            }

            if (!name && !price && !description && !stock && !active && !filename && !categoryId) {
                await removeUploadedFile(req.file);
                return res.status(400).json({
                    success: false,
                    msg: "No hay información para actualizar"
                });
            }

            if (name) {
                const existente = await buscarNombreRepetido(Product, "name", name, id);
                if (existente) {
                    await removeUploadedFile(req.file);
                    return responderNombreRepetido(res, existente);
                }
            }

            const categoryFounded = await Category.findByPk(categoryId);

            if (!categoryFounded) {
                await removeUploadedFile(req.file);
                return res.status(404).json({
                    success: false,
                    msg: "Categoría no encontrada"
                });
            }

            // Podriamos validar si son string vacios osea no se cambian todos, solo los que realmente son distintos
            await product.update({
                name: typeof name === "string" ? name.trim() : name,
                img: filename,
                price,
                description,
                stock,
                disabled: active,
                categoryId,
            });

            // Recién ahora que el producto se guardó, se borra la imagen anterior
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
                msg: "Producto actualizado correctamente",
                data: product
            });
        } catch (error) {
            await removeUploadedFile(req.file);
            console.error(error.message);
            next(error);
        }
    },
    createProduct: async (req, res, next) => {
        try {
            
            console.log("req.body", req.body);
            console.log("req.files", req.file);

            const { name, price, description, stock, active, categoryId } = req.body;

            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    msg: "La imagen es obligatoria"
                });
            }
            const { filename } = req.file;

            if (!name || !price || !stock || !active || !categoryId || !description) {
                await removeUploadedFile(req.file);
                return res.status(400).json({
                    success: false,
                    msg: "Faltan campos obligatorios"
                });
            }

            const existente = await buscarNombreRepetido(Product, "name", name);
            if (existente) {
                await removeUploadedFile(req.file);
                return responderNombreRepetido(res, existente);
            }

            const categoryFounded = await Category.findByPk(categoryId);

            if (!categoryFounded) {
                await removeUploadedFile(req.file);
                return res.status(404).json({
                    success: false,
                    msg: "Categoría no encontrada"
                });
            }

            const newProduct = await Product.create({
                name: name.trim(),
                img: filename,
                price,
                description,
                stock,
                active,
                categoryId,
                //category: categoryFounded
            });

            res.status(201).json({
                success: true,
                msg: "Producto creado con éxito",
                data: newProduct
            });
        } catch (error) {
            await removeUploadedFile(req.file);
            console.error(error.message);
            next(error);
        }
    },
    statusProduct: async (req, res) => {
        try {
            const { id } = req.params;
            const { disabled } = req.body;
            if (!id) {
                return res.status(400).json({
                    success: false,
                    msg: "Falta el ID del producto"
                });
            }

            if (disabled === undefined) {
                return res.status(400).json({
                    success: false,
                    msg: "Falta el estado del producto"
                });
            }

            const product = await Product.findByPk(id);
            if (!product) {
                return res.status(404).json({
                    success: false,
                    msg: "Producto no encontrado"
                });
            }

            await product.update({ disabled });

            res.status(200).json({
                success: true,
                msg: `Estado del producto actualizado a ${disabled ? 'deshabilitado' : 'habilitado'}`,
                data: product
            });
        } catch (error) {
            console.error(error.message);
            next(error);
        }
    }
};

export default productsController;