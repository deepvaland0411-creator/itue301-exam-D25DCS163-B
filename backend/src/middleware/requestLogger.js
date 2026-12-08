/**
 * Global requestLogger middleware applied to every incoming HTTP request.
 */
function requestLogger(req, res, next) {
  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        `[${req.method}] [${req.originalUrl}] [${res.statusCode}] [${durationMs.toFixed(2)} ms]`
      );
    }
  });

  next();
}

module.exports = requestLogger;
