/**
 * Role-based authorization middleware.
 * Must be placed after authGuard.
 */
function authorize(...roles) {
  const flatRoles = roles.flat();
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required before role authorization.',
      });
    }

    if (!flatRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied: requires role ${flatRoles.join(' or ')}.`,
      });
    }

    return next();
  };
}

module.exports = authorize;

