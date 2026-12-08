import swaggerAutogen from "swagger-autogen";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const doc = {
  info: {
    title: "API de FitCenter",
    description: "Documentación de la API para la gestión de FitCenter",
  },
  host: process.env.HOST || "localhost:3000",
  schemes: [process.env.SCHEME || "http"],
  // Botón "Authorize" de Swagger: las rutas que cambian datos piden sesión.
  // Pegá ahí "Bearer <token>" (el token sale de POST /users/login o del
  // localStorage del front). Si ya iniciaste sesión en el front en este mismo
  // navegador, la cookie también alcanza.
  securityDefinitions: {
    BearerAuth: {
      type: "apiKey",
      name: "Authorization",
      in: "header",
      description: "Pegá: **Bearer &lt;token&gt;** (el token lo devuelve POST /users/login)",
    },
  },
  security: [
    {
      BearerAuth: [],
    },
  ],
};

const outputFile = "./swagger_output.json";
const endpointsFiles = ["../index.js"];

swaggerAutogen()(outputFile, endpointsFiles, doc).then(() => {
  require("../index.js");
});
