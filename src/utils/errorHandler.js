const errorHandler = (err, req, res, next) => {

  const statusCode = err.statusCode || 500;

  res.status(statusCode).json({
    status: "error",
    success: err.success || false,
    message: err.message || "Error interno del servidor",
    // Código opcional para que el front reaccione (por ejemplo "email_not_confirmed")
    ...(typeof err.code === "string" && err.statusCode && { code: err.code }),
  });
};

export default errorHandler