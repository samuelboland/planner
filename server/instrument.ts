import * as Sentry from "@sentry/node";

/**
 * Error reporting to any Sentry-protocol backend (Sentry, GlitchTip, Bugsink).
 * No-op unless SENTRY_DSN is set, so dev runs and tests stay silent. Must be
 * imported before anything else so the SDK can hook uncaught exceptions and
 * unhandled rejections.
 */
const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
  });
}
