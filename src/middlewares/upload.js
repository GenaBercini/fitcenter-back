import multer from "multer";

const TIPOS = ["image/png", "image/jpg", "image/jpeg", "image/webp"];

const fileFilter = (req, file, cb) => {
  if (TIPOS.includes(file.mimetype)) cb(null, true);
  else cb(new Error("Solo se permiten imágenes (jpg, png o webp)"), false);
};

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 8 * 1024 * 1024 },
});

export default upload;
