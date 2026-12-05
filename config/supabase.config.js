import { createClient } from "@supabase/supabase-js";
import User from "../src/models/User.js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);
// Formatos de foto de perfil que se aceptan y tamaño máximo (ya decodificada)
const FORMATOS_FOTO = { png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg", webp: "image/webp" };
const MAX_BYTES_FOTO = 5 * 1024 * 1024; // 5 MB

// La foto se guarda siempre como public/<uid>.png (updateUserImage la busca con ese nombre);
// el tipo real (png, jpeg o webp) va en el contentType, que es lo que usa el navegador.
const rutaFoto = (uid) => `public/${uid}.png`;

export async function createUserImage(supabase, uid, imageBase64) {
  try {
    if (!imageBase64) {
      return { success: false, error: "No se recibió ninguna imagen" };
    }
    const match = /^data:image\/(png|jpe?g|webp);base64,(.+)$/i.exec(String(imageBase64));
    if (!match) {
      return { success: false, error: "La imagen tiene que ser PNG, JPG o WEBP" };
    }
    const contentType = FORMATOS_FOTO[match[1].toLowerCase()];
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length) return { success: false, error: "La imagen está vacía" };
    if (buffer.length > MAX_BYTES_FOTO) {
      return { success: false, error: "La imagen pesa más de 5 MB" };
    }

    const { error: uploadError } = await supabase.storage
      .from("user-images")
      .upload(rutaFoto(uid), buffer, { contentType, upsert: true });
    if (uploadError) return { success: false, error: uploadError.message };

    const { data: publicUrl } = supabase.storage.from("user-images").getPublicUrl(rutaFoto(uid));
    return { success: true, url: publicUrl.publicUrl };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Borra la foto de perfil (se usa para deshacer un registro que falló a mitad de camino)
export async function deleteUserImage(supabase, uid) {
  try {
    const { error } = await supabase.storage.from("user-images").remove([rutaFoto(uid)]);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function updateUserImage(supabase, uid, imageBase64) {
  try {
    if (!imageBase64) {
      return { success: false, error: "No image provided" };
    }
    if (uid !== supabase.auth.getUser().data.user.id) {
      return {
        success: false,
        error: "No tienes permiso para actualizar esta imagen",
      };
    }
    const { data: exists, error: existsError } = await supabase.storage
      .from("user-images")
      .list("public", { search: `${uid}.png` });

    if (existsError) return { success: false, error: existsError.message };
    if (!exists || exists.length === 0) {
      return {
        success: false,
        error: "La imagen no existe, no se puede actualizar",
      };
    }

    const { error } = await supabase.storage
      .from("user-images")
      .upload(`public/${uid}.png`, Buffer.from(imageBase64, "base64"), {
        contentType: "image/png",
        upsert: true,
      });

    if (error) return { success: false, error: error.message };

    const url = `${process.env.SUPABASE_URL}/storage/v1/object/public/user-images/${uid}.png`;
    return { success: true, url };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export const authenticateUser = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({ message: "Token no proporcionado" });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({ message: "Token inválido o expirado" });
    }

    const user = await User.findOne({ where: { uid: data.user.id } });
    if (!user) {
      return res.status(404).json({ message: "Usuario no encontrado" });
    }
    req.user = user;
    next();
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error al autenticar", error: err.message });
  }
};