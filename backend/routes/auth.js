import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const router = express.Router();

// Register
router.post("/register", async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (![name,email,password].every(v=>typeof v === "string" && v.trim()))
    return res.status(400).json({error:"Missing registration fields"});
  try {
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ error: "Email already exists" });

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed });

    res.status(201).json({ message: "User registered successfully!!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to register user" });
  }
});

// Login
router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (![email,password].every(v=>typeof v === "string" && v.trim()))
    return res.status(400).json({error:"Missing credentials"});
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: "Invalid credentials" });

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "1d" });
    res.set("Cache-Control","no-store").json({ token, user: { _id:user._id, name:user.name, email:user.email } });
  } catch (err) {
    res.status(500).json({ error: "Login failed" });
  }
});

export default router;
