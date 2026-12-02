import { redirect } from "next/navigation";

/**
 * Entry point.
 *
 * Sends people to the dashboard — what needs attention right now
 * (docs/PHASES.md §25) — rather than to configuration, which most staff
 * never open.
 *
 * It used to send them to `/patients`, the start of the core workflow
 * (docs/PRD.md §6). Somebody without `dashboard:read` still gets sent on
 * from here — a receptionist holds no dashboard grant in the default roles
 * and must not begin the day on a refusal — but to the first screen their
 * own permissions describe rather than to `/patients` regardless
 * (`components/shell/landing.ts`, docs/UI_UX.md §4.2).
 *
 * The signed-in destination stays a client-side decision: `/dashboard`
 * redirects to `/login` if there is no session, and the sign-in page
 * redirects back once there is. Deciding here would mean reading a
 * credential on the server that deliberately lives only in the browser's
 * memory and an httpOnly cookie — and it is also why the permission check
 * cannot happen here.
 */
export default function HomePage() {
  redirect("/dashboard");
}
