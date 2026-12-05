import { enviarMail } from "./mailer.js";

// Evita que se cuele HTML en el mail a través del nombre
const escapeHtml = (text = "") =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

/**
 * Manda el mail para confirmar la cuenta recién creada.
 * Usa el mismo servicio de mails que el formulario de contacto (Brevo en producción,
 * SMTP en tu máquina; ver mailer.js), así no dependemos del servidor de Supabase,
 * que solo manda 2 mails por hora y únicamente a las personas del equipo del proyecto.
 */
export const enviarMailConfirmacion = async ({ to, nombre, link }) => {
  const saludo = nombre ? `¡Hola, ${nombre}!` : "¡Hola!";

  return enviarMail({
    fromName: "FitCenter",
    to,
    subject: "Confirmá tu cuenta de FitCenter",
    text:
      `${saludo}\n\n` +
      "Gracias por registrarte en FitCenter. Para activar tu cuenta, abrí este link:\n\n" +
      `${link}\n\n` +
      "Si no creaste una cuenta, podés ignorar este mail.",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; color: #1A202C;">
        <h2 style="margin-bottom: 8px;">${escapeHtml(saludo)}</h2>
        <p>Gracias por registrarte en <strong>FitCenter</strong>. Para activar tu cuenta, tocá el botón:</p>
        <p style="text-align: center; margin: 28px 0;">
          <a href="${link}"
             style="background: #3182CE; color: #fff; padding: 12px 24px; border-radius: 8px;
                    text-decoration: none; font-weight: bold; display: inline-block;">
            Confirmar mi cuenta
          </a>
        </p>
        <p style="font-size: 13px; color: #718096;">
          Si el botón no funciona, copiá y pegá este link en el navegador:<br>
          <a href="${link}" style="color: #3182CE; word-break: break-all;">${link}</a>
        </p>
        <p style="font-size: 13px; color: #718096;">Si no creaste una cuenta, podés ignorar este mail.</p>
      </div>
    `,
  });
};