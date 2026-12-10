import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

// Cliente aparte: el compartido guarda la sesión del último login y Storage respondería con los permisos de ese usuario
let cliente;
const storage = () => {
  cliente ??= createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cliente.storage;
};

const BUCKET = "imagenes";
const EXTENSIONES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
let bucketListo = false;

const asegurarBucket = async () => {
  if (bucketListo) return;
  const { data } = await storage().getBucket(BUCKET);
  if (!data) {
    const { error } = await storage().createBucket(BUCKET, { public: true });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketListo = true;
};

export const subirImagen = async (file, carpeta) => {
  await asegurarBucket();
  const ext = EXTENSIONES[file.mimetype] || "jpg";
  const ruta = `${carpeta}/${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
  const { error } = await storage()
    .from(BUCKET)
    .upload(ruta, file.buffer, { contentType: file.mimetype });
  if (error) throw new Error(`No se pudo subir la imagen: ${error.message}`);
  return storage().from(BUCKET).getPublicUrl(ruta).data.publicUrl;
};

// Las imágenes viejas pueden ser una URL de Supabase o un archivo de la carpeta uploads
export const borrarImagen = async (img) => {
  if (!img) return;
  try {
    const marca = `/object/public/${BUCKET}/`;
    if (img.includes(marca)) {
      await storage().from(BUCKET).remove([img.split(marca)[1]]);
    } else if (!/^https?:/.test(img)) {
      await fs.promises.unlink(path.join("uploads", path.basename(img)));
    }
  } catch (err) {
    console.error("No se pudo borrar la imagen anterior:", err.message);
  }
};
