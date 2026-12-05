import nodemailer from "nodemailer";

/* ------------------------------------------------------------------
/* Servicio de mails
/*  1. BREVO_API_KEY -> API de Brevo por HTTPS. Es lo que se usa en    
/*     producción: el plan gratis de Render bloquea el SMTP.           
/*  2. SMTP_HOST     -> un servidor SMTP (por ejemplo Gmail). Sirve en 
/*     tu máquina.                                                     
/*  3. Nada configurado:                                               
/*     - en tu máquina: Ethereal, una casilla de prueba que NO le      
/*       entrega el mail a nadie (el link para verlo sale en la        
/*       terminal);                                                    
/*     - en producción: error, para no "mandar" mails que nunca llegan.
/* ------------------------------------------------------------------ */

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

// Render define RENDER=true y NODE_ENV=production en los servicios que corren ahí
const enProduccion = () =>
  process.env.NODE_ENV === "production" || process.env.RENDER === "true";

/** "brevo" | "smtp" | "prueba" | "ninguno" */
export const servicioDeMail = () => {
  if (process.env.BREVO_API_KEY) return "brevo";
  if (process.env.SMTP_HOST) return "smtp";
  return enProduccion() ? "ninguno" : "prueba";
};

// Remitente. En Brevo tiene que ser un email verificado en tu cuenta de Brevo.
const remitente = () =>
  servicioDeMail() === "brevo"
    ? process.env.MAIL_FROM || process.env.SMTP_USER
    : process.env.SMTP_USER || process.env.MAIL_FROM || "no-reply@fitcenter.com";

// Para mostrar al arrancar el servidor qué servicio de mails se está usando
export const describirServicioDeMail = () => {
  switch (servicioDeMail()) {
    case "brevo":
      return remitente()
        ? `📧 Mails: Brevo (API), remitente ${remitente()}`
        : "⚠️ Mails: Brevo, pero falta MAIL_FROM (el email remitente verificado en Brevo)";
    case "smtp":
      return `📧 Mails: SMTP ${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}, remitente ${remitente()}`;
    case "prueba":
      return "⚠️ Mails: casilla de prueba (Ethereal). Los mails NO le llegan a nadie; el link para verlos sale en esta terminal.";
    default:
      return "❌ Mails: no hay servicio configurado. Agregá BREVO_API_KEY y MAIL_FROM en las variables de entorno: hasta entonces no se pueden registrar usuarios ni usar el formulario de contacto.";
  }
};

/* ---------------------------- SMTP / Ethereal ---------------------------- */
let transporterPromise;

// Arma la conexión con el servidor SMTP una sola vez
const createTransporter = async () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST) {
    const port = Number(SMTP_PORT) || 587;
    return nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    });
  }

  const testAccount = await nodemailer.createTestAccount();
  console.warn("SMTP no configurado. Los mails le llegan a ethereal");
  return nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: { user: testAccount.user, pass: testAccount.pass },
  });
};

export const getTransporter = () => {
  if (!transporterPromise) {
    transporterPromise = createTransporter().catch((err) => {
      transporterPromise = undefined; // si falla, el próximo envío lo vuelve a intentar
      throw err;
    });
  }
  return transporterPromise;
};

export const isTestMailer = () => servicioDeMail() === "prueba";

export const getPreviewUrl = (info) => nodemailer.getTestMessageUrl(info);

/* -------------------------------- Brevo -------------------------------- */
// "mail@x.com" o { name, address } -> { email, name } (formato de Brevo)
const aContactoBrevo = (destino) =>
  typeof destino === "string"
    ? { email: destino }
    : { email: destino.address || destino.email, ...(destino.name && { name: destino.name }) };

const enviarConBrevo = async ({ fromName, to, replyTo, subject, html }) => {
  if (!remitente()) {
    throw new Error("Falta MAIL_FROM: el email remitente verificado en Brevo");
  }

  const res = await fetch(BREVO_URL, {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: fromName, email: remitente() },
      to: [aContactoBrevo(to)],
      ...(replyTo && { replyTo: aContactoBrevo(replyTo) }),
      subject,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Brevo respondió ${res.status}: ${data.message || data.code || "error desconocido"}`);
  }
  return { messageId: data.messageId };
};

/* --------------------------- Función para usar --------------------------- */
/**
 * Manda un mail con el servicio que esté configurado.
 *
 *   await enviarMail({
 *     fromName: "FitCenter",
 *     to: "persona@mail.com",               // o { name, address }
 *     replyTo: { name, address },           // opcional
 *     subject: "...",
 *     text: "...",                          // versión sin formato (para SMTP)
 *     html: "<p>...</p>",
 *   });
 */
export const enviarMail = async ({ fromName = "FitCenter", to, replyTo, subject, text, html }) => {
  const servicio = servicioDeMail();

  if (servicio === "ninguno") {
    throw new Error(
      "No hay servicio de mails configurado en producción: faltan BREVO_API_KEY y MAIL_FROM"
    );
  }

  if (servicio === "brevo") {
    return enviarConBrevo({ fromName, to, replyTo, subject, html });
  }

  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: { name: fromName, address: remitente() },
    to,
    ...(replyTo && { replyTo }),
    subject,
    text,
    html,
  });

  if (servicio === "prueba") {
    console.log("Vista previa del mail (casilla de prueba, no le llega a nadie):", getPreviewUrl(info));
  }
  return info;
};