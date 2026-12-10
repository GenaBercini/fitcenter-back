const errorHandler = (err, req, res, next) => {

  const statusCode = Number(err.statusCode) || 500;

  res.status(statusCode).json({
    status: "error",
    success: err.success || false,
    message: err.message || "Error interno del servidor",
    ...(typeof err.code === "string" && statusCode !== 500 && { code: err.code }),
  });
};

export default errorHandler