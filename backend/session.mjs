import jwt from "jsonwebtoken";

export function requireSession(req,res,next) {
  const token = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") || "")?.[1];
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET, {algorithms:["HS256"]});
    if (typeof claims.id !== "string" || !claims.id || !Number.isFinite(claims.exp))
      throw Error("Invalid claims");
    req.ownerId = claims.id;
  } catch {
    return res.status(401).json({error:"Sign in again"});
  }
  next();
}
