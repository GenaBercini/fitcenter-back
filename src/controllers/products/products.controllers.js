import Product from "../../models/Product.js";
import Category from "../../models/Category.js";
import { Op } from "sequelize";
import buscarNombreRepetido from "../../utils/buscarNombreRepetido.js";
import { subirImagen, borrarImagen } from "../../utils/imagenes.js";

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
                    stock: { [Op.gte]: 1 }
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
            const imagen = req.file || lastImg;

            if (!id) {
                return res.status(400).json({
                    success: false,
                    msg: "Falta el ID del producto"
                });
            }

            const product = await Product.findByPk(id);
            if (!product) {
                return res.status(404).json({
                    success: false,
                    msg: "Producto no encontrado"
                });
            }

            if (!name && !price && !description && !stock && !active && !imagen && !categoryId) {
                return res.status(400).json({
                    success: false,
                    msg: "No hay información para actualizar"
                });
            }

            if (name) {
                const existente = await buscarNombreRepetido(Product, "name", name, id);
                if (existente) {
                    return responderNombreRepetido(res, existente);
                }
            }

            const categoryFounded = await Category.findByPk(categoryId);

            if (!categoryFounded) {
                return res.status(404).json({
                    success: false,
                    msg: "Categoría no encontrada"
                });
            }

            const img = req.file ? await subirImagen(req.file, "productos") : lastImg;
            await product.update({
                name: typeof name === "string" ? name.trim() : name,
                img,
                price,
                description,
                stock,
                disabled: active,
                categoryId,
            });

            if (req.file && lastImg) await borrarImagen(lastImg);

            res.status(200).json({
                success: true,
                msg: "Producto actualizado correctamente",
                data: product
            });
        } catch (error) {
            console.error(error.message);
            next(error);
        }
    },
    createProduct: async (req, res, next) => {
        try {
            

            const { name, price, description, stock, active, categoryId } = req.body;

            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    msg: "La imagen es obligatoria"
                });
            }

            if (!name || !price || !stock || !active || !categoryId || !description) {
                return res.status(400).json({
                    success: false,
                    msg: "Faltan campos obligatorios"
                });
            }

            const existente = await buscarNombreRepetido(Product, "name", name);
            if (existente) {
                return responderNombreRepetido(res, existente);
            }

            const categoryFounded = await Category.findByPk(categoryId);

            if (!categoryFounded) {
                return res.status(404).json({
                    success: false,
                    msg: "Categoría no encontrada"
                });
            }

            const img = await subirImagen(req.file, "productos");
            const newProduct = await Product.create({
                name: name.trim(),
                img,
                price,
                description,
                stock,
                active,
                categoryId,
            });

            res.status(201).json({
                success: true,
                msg: "Producto creado con éxito",
                data: newProduct
            });
        } catch (error) {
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