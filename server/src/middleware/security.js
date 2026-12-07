import rateLimit from 'express-rate-limit';

// General API traffic: generous, just there to blunt scripted abuse.
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

// Auth endpoints (login, register, forgot-password): tighter, since
// these are the classic brute-force/credential-stuffing/spam targets.
// This sits alongside the existing per-account 5-attempt lockout in
// auth.js — that one protects a single account, this one protects the
// endpoint itself against distributed attempts across many accounts.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts from this network. Please wait a few minutes and try again.' },
});
