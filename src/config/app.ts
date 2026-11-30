/**
 * Static application identity. Values that vary per environment belong in
 * `src/config/env.ts`, not here.
 */
export const appConfig = {
  name: "Lab Management System",
  shortName: "LMS",
  description:
    "Multi-tenant laboratory management system for patients, orders, samples, results and reports.",
} as const;
