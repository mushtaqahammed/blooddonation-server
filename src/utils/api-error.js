export class ApiError extends Error {
  constructor(status, message, code) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
  }
}

export function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next)
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: "API route not found.",
    code: "NOT_FOUND",
  })
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof ApiError) {
    return res
      .status(error.status)
      .json({ error: error.message, code: error.code })
  }

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "Invalid JSON request body.",
      code: "INVALID_BODY",
    })
  }

  if (error?.name === "MulterError") {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        error: "Images must be 5 MB or smaller.",
        code: "VALIDATION_ERROR",
      })
    }

    return res.status(400).json({
      error: "Invalid upload request.",
      code: "VALIDATION_ERROR",
    })
  }

  console.error("Unexpected API error:", error)
  return res.status(500).json({
    error: "Something went wrong on the server. Please try again.",
  })
}
