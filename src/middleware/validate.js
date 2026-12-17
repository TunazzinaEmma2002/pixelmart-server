// validate(schema) parses req.body with zod and replaces it with the clean version.
export const validate = (schema) => (req, _res, next) => {
  req.body = schema.parse(req.body ?? {});
  next();
};
