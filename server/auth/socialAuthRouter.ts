import { Router } from "express";
import passport from "./passport";
import type { users } from "../../drizzle/schema";

const router = Router();

// Google OAuth Routes
router.get(
  "/google",
  passport.authenticate("google", {
    scope: ["profile", "email"],
  })
);

router.get(
  "/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/login?error=google_auth_failed",
  }),
  (req, res) => {
    // Successful authentication, redirect to dashboard
    res.redirect("/dashboard");
  }
);

// Logout route
router.post("/logout", (req, res) => {
  req.logout(err => {
    if (err) {
      return res.status(500).json({ error: "Logout failed" });
    }
    res.json({ success: true });
  });
});

// Get current user
router.get("/me", (req, res) => {
  if (req.isAuthenticated()) {
    // Passport deserializes a full database row. Only expose profile fields.
    const { id, name, email, role, photoUrl } =
      req.user as typeof users.$inferSelect;
    res.json({ user: { id, name, email, role, photoUrl } });
  } else {
    res.status(401).json({ error: "Not authenticated" });
  }
});

export default router;
