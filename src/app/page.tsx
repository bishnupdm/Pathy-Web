import { redirect } from "next/navigation";

/**
 * Entry point.
 *
 * Sends people to the dashboard — what needs attention right now
 * (docs/PHASES.md §25) — rather than to configuration, which most staff
 * never open.
 *
 * It used to send them to `/patients`, the start of the core workflow
 * (docs/PRD.md §6). That is still where somebody without `dashboard:read`
 * ends up: the dashboard redirects them there itself, because a
 * receptionist holds no dashboard grant in the default roles and must not
 * begin the day on a refusal.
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
