"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { apiData } from "@/lib/api-client";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { planSpecimens } from "./specimen-plan";
import type { SpecimenPlan } from "./specimen-plan";
import type { OrderableTest, PackageDetail } from "./types";

/** A package the plan is waiting on, or could not read. */
export interface NamedPackage {
  id: string;
  name: string;
}

export interface SpecimenPlanState {
  /** What the order will need, computed the way the server will. */
  plan: SpecimenPlan;
  /** Packages whose tests have not arrived yet — the plan is incomplete. */
  pending: readonly NamedPackage[];
  /** Packages whose tests could not be read at all. */
  unreadable: readonly NamedPackage[];
  /** A sample type's or container's name, by id. Null when neither names it. */
  label: (id: string | null) => string | null;
}

/**
 * Which specimens the chosen tests will need, live —
 * docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9, §S.3 S-4, Phase UI-15.
 *
 * Extracted from `SpecimenPlanPanel` so the answer is **data** rather than
 * something trapped inside a rendered panel. Two screens need it now, and
 * both need it for more than drawing: the screen placing the order refuses to
 * send one whose test has no configured specimen type, and the review before
 * that has to show the same tubes. The panel reporting its own plan upwards
 * through a callback — and guarding that callback against a render loop —
 * was the shape of a component that had been asked to own a fact about the
 * order.
 *
 * `planSpecimens` is still the only thing that groups, and it mirrors
 * `groupForCollection` on the server. This hook only feeds it: the chosen
 * tests, plus the tests inside each chosen package.
 *
 * ## A package costs one request, once
 *
 * `GET /tests` carries `sampleTypeId` on every row, but a package's rows are
 * not in the list response at all — only `GET /packages/:id` has them. So a
 * package is expanded on selection and remembered for the life of the
 * screen: selecting, removing and re-selecting the same package does not ask
 * again.
 *
 * A package whose expansion has not arrived is reported as **pending** rather
 * than silently omitted. A plan that said "1 specimen" while a panel of six
 * was still loading would be read as the answer.
 */
export function useSpecimenPlan({
  tests,
  packages,
}: {
  /** The individually chosen tests, in the order they were added. */
  tests: readonly OrderableTest[];
  /** The chosen packages, which contribute the tests they contain. */
  packages: readonly NamedPackage[];
}): SpecimenPlanState {
  const sampleTypes = useCatalogueOptions("sample-types");
  const containers = useCatalogueOptions("containers");

  /** Package id → its tests. Absent means "not read yet". */
  const [contents, setContents] = useState<Record<string, OrderableTest[]>>({});
  const [failed, setFailed] = useState<readonly string[]>([]);

  /**
   * Which packages have been asked for, so none is asked for twice.
   *
   * A ref rather than state because it must not re-render anything, and
   * because the check and the write have to happen in the same pass — a
   * second render between them is what would send the second request.
   */
  const requested = useRef<Set<string>>(new Set());

  /**
   * Mounted, rather than a per-run `active` flag.
   *
   * The usual per-effect flag would be wrong here: adding a second package
   * re-runs this effect, and the first run's cleanup would then discard the
   * first package's answer — which, with `requested` holding its id, would
   * never be asked for again.
   */
  const mounted = useRef(true);
  useEffect(() => {
    // Reset on every mount, not just set once at declaration: StrictMode's
    // development-only mount→cleanup→mount tears this down and back up
    // before the first request can resolve, and without resetting it here
    // the ref would be stuck `false` from the synthetic unmount — silently
    // dropping every `setContents`/`setFailed` for the real, mounted
    // component for the rest of its life.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const packageKey = packages.map((chosen) => chosen.id).join(",");

  useEffect(() => {
    if (packageKey === "") return;

    for (const id of packageKey.split(",")) {
      if (requested.current.has(id)) continue;
      requested.current.add(id);

      apiData<PackageDetail>(`/api/v1/packages/${id}`)
        .then((detail) => {
          if (mounted.current) setContents((current) => ({ ...current, [id]: detail.tests }));
        })
        .catch(() => {
          // Said on screen rather than retried: a plan quietly missing a
          // panel's tubes is worse than a plan that admits it.
          if (mounted.current) setFailed((current) => [...current, id]);
        });
    }
  }, [packageKey]);

  const label = useMemo(() => {
    const byId = new Map([...sampleTypes, ...containers].map((o) => [o.value, o.label]));
    return (id: string | null) => (id === null ? null : (byId.get(id) ?? null));
  }, [sampleTypes, containers]);

  /**
   * Every test the order will carry: the chosen ones, then each package's,
   * in selection order — so the container a tube reports is the first one
   * named in the order somebody actually built.
   */
  const everyTest = useMemo(
    () => [...tests, ...packages.flatMap((chosen) => contents[chosen.id] ?? [])],
    [tests, packages, contents],
  );

  const plan = useMemo<SpecimenPlan>(() => planSpecimens(everyTest), [everyTest]);

  const unread = packages.filter((chosen) => contents[chosen.id] === undefined);

  return {
    plan,
    pending: unread.filter((chosen) => !failed.includes(chosen.id)),
    unreadable: unread.filter((chosen) => failed.includes(chosen.id)),
    label,
  };
}
