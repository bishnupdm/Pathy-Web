"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TestTubes } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { Surface } from "@/components/ui/surface";
import type { OrderableTest, PackageDetail } from "./types";

/**
 * One tube this order will need, and what it carries.
 *
 * Exported because the grouping is the part worth testing: it has to agree
 * with `SamplesService.planForOrder`, and a screen test asserting rendered
 * text would not say whether it does.
 */
export interface PlannedSpecimen {
  sampleTypeId: string;
  /** The first container named among the tests on this tube. */
  containerId: string | null;
  /** Test names, in the order they were chosen. */
  tests: string[];
}

export interface SpecimenPlan {
  specimens: PlannedSpecimen[];
  /**
   * Tests the laboratory has **said** need no tube —
   * `requires_specimen = false`. A configuration choice, not an error.
   */
  noSpecimen: string[];
  /**
   * Tests that need a tube and name no specimen type.
   *
   * These used to be counted in `noSpecimen`, which is the defect this
   * split exists to fix: the preview told a receptionist no specimen was
   * needed for a test that in fact could not be reported at all, because
   * nothing would ever be drawn for it. They are not orderable — the server
   * refuses the order and names them — so the screen has to say so before
   * the order is attempted.
   */
  unconfigured: string[];
}

/**
 * Which of the three states a test is in.
 *
 * An absent `requiresSpecimen` reads as `true`, matching the column's own
 * default: a server that predates the column has tests that need specimens,
 * and treating the absence as `false` would restore exactly the silent
 * "no specimen needed" this replaced.
 */
export function specimenRequirement(
  test: OrderableTest,
): "planned" | "none-needed" | "unconfigured" {
  if (test.requiresSpecimen === false) return "none-needed";
  return test.sampleTypeId === null ? "unconfigured" : "planned";
}

/**
 * Which specimens an order will plan, computed the way the server will.
 *
 * `SamplesService.planForOrder` is the authority and this mirrors it
 * exactly: **one specimen per distinct `tests.sample_type_id`**, the
 * container taken from the first test that names one (`??=`, so a null does
 * not win over a later value), and a test configured as needing no specimen
 * — `requires_specimen = false` — skipped.
 *
 * A test that needs a specimen and names no type is **neither grouped nor
 * skipped**: it goes to `unconfigured`, because `OrdersService.resolveLines`
 * refuses an order containing one. That used to be the same silent skip on
 * both sides, and it was wrong on both: the server planned no tube and the
 * preview called it "no specimen needed".
 *
 * Mirroring a server rule in the browser is normally the thing not to do.
 * It is justified here by what the preview is *for*: the answer is needed
 * before the order exists, so there is nothing to ask the server about yet,
 * and the preview makes no claim the server then has to honour — placing the
 * order is still what decides which tubes exist (docs/PHASES.md §16). If
 * `planForOrder` ever groups differently, this has to move with it, which
 * is why the rule is quoted here rather than paraphrased.
 */
export function planSpecimens(tests: readonly OrderableTest[]): SpecimenPlan {
  const specimens = new Map<string, PlannedSpecimen>();
  const noSpecimen: string[] = [];
  const unconfigured: string[] = [];

  for (const test of tests) {
    const requirement = specimenRequirement(test);

    if (requirement === "none-needed") {
      noSpecimen.push(test.name);
      continue;
    }

    if (requirement === "unconfigured") {
      // Not grouped, not counted, not called "no specimen needed". The
      // server will refuse the order naming this test, and the preview's
      // job is to say so first.
      unconfigured.push(test.name);
      continue;
    }

    // `specimenRequirement` has established this is non-null.
    const sampleTypeId = test.sampleTypeId as string;

    const existing = specimens.get(sampleTypeId);
    if (existing) {
      existing.containerId ??= test.containerId;
      existing.tests.push(test.name);
      continue;
    }

    specimens.set(sampleTypeId, {
      sampleTypeId,
      containerId: test.containerId,
      tests: [test.name],
    });
  }

  return { specimens: [...specimens.values()], noSpecimen, unconfigured };
}

/**
 * The specimen preview on the order builder —
 * docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9, §S.3 S-4, Phase UI-15.
 *
 * The builder used to show a name, a code and a price, so which tubes an
 * order would need was knowable only after it was placed — by which time
 * the patient has often left the counter. Everything this needs is already
 * on the catalogue rows the builder fetched.
 *
 * ## A package costs one request, once
 *
 * `GET /tests` carries `sampleTypeId` on every row, but a package's rows are
 * not in the list response at all — only `GET /packages/:id` has them. So a
 * package is expanded on selection and remembered for the life of the
 * screen: selecting, removing and re-selecting the same package does not
 * ask again.
 *
 * A package whose expansion has not arrived yet is **stated as unknown**
 * rather than silently omitted. A plan that said "1 specimen" while a panel
 * of six was still loading would be read as the answer.
 */
export function SpecimenPlanPanel({
  tests,
  packages,
  onPlanChange,
}: {
  /** The individually chosen tests, in the order they were added. */
  tests: readonly OrderableTest[];
  /** The chosen packages, which contribute the tests they contain. */
  packages: readonly { id: string; name: string }[];
  /**
   * The plan, each time it changes — so the screen placing the order can
   * refuse to submit one the server would reject.
   *
   * Reported upwards rather than computed twice. The expansion of a package
   * into its tests is a request, and a second caller computing its own plan
   * would issue a second one and could disagree with what is on screen.
   */
  onPlanChange?: (plan: SpecimenPlan) => void;
}) {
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
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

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

  const plan = useMemo(() => planSpecimens(everyTest), [everyTest]);

  /**
   * The plan reported upwards, in an effect and only when it actually
   * changed.
   *
   * The content comparison is not an optimisation — it is what stops a
   * render loop. A caller passing `tests` as an inline `flatMap` hands this
   * component a new array on every render, which makes `everyTest` new,
   * which makes `plan` new; reporting that to a parent who stores it in
   * state would re-render, re-derive and report again, for ever. (It did.
   * `order-builder` memoises its two arrays for the same reason, and this
   * guard means the next caller does not have to remember to.)
   *
   * The ref is written inside the effect, never during render.
   */
  const reported = useRef<string | null>(null);
  useEffect(() => {
    const signature = JSON.stringify(plan);
    if (reported.current === signature) return;
    reported.current = signature;
    onPlanChange?.(plan);
  }, [plan, onPlanChange]);

  const unread = packages.filter((chosen) => contents[chosen.id] === undefined);
  const pending = unread.filter((chosen) => !failed.includes(chosen.id));
  const unreadable = unread.filter((chosen) => failed.includes(chosen.id));
  const nothingChosen = tests.length === 0 && packages.length === 0;

  if (nothingChosen) return null;

  return (
    <Surface level="band" padding="sm" as="section" aria-labelledby="specimen-plan-heading">
      <h3
        id="specimen-plan-heading"
        className="flex items-center gap-xs text-label text-ink-secondary"
      >
        <TestTubes aria-hidden="true" className="size-4" />
        {plan.specimens.length === 1
          ? "1 specimen will be planned"
          : `${String(plan.specimens.length)} specimens will be planned`}
      </h3>

      <ul className="mt-sm flex flex-col gap-xs">
        {plan.specimens.map((specimen) => (
          <li key={specimen.sampleTypeId} className="text-small text-ink">
            <span className="font-medium">
              {label(specimen.sampleTypeId) ?? "Specimen type not listed"}
            </span>
            {" · "}
            <span className="text-ink-secondary">
              {label(specimen.containerId) ?? "no container named"}
            </span>
            <span className="block text-caption text-ink-muted">{specimen.tests.join(", ")}</span>
          </li>
        ))}
      </ul>

      {/* The refusal, before the order is attempted. In the business-status
          palette and not the feedback one: the catalogue is in a state that
          cannot be ordered against, which is a fact about configuration
          rather than a fault in what the receptionist just did. */}
      {plan.unconfigured.length > 0 ? (
        <div
          role="status"
          className="mt-sm rounded-md bg-status-rejected-bg px-md py-sm text-small text-ink"
        >
          <p className="font-semibold text-status-rejected-fg">
            <span aria-hidden="true">! </span>
            {plan.unconfigured.length === 1
              ? "1 test cannot be ordered yet"
              : `${String(plan.unconfigured.length)} tests cannot be ordered yet`}
          </p>
          <p className="mt-xs">
            No specimen type is configured for {plan.unconfigured.join(", ")}. Set one under Master
            data → Tests, or mark the test as needing no specimen. Placing this order will be
            refused until then.
          </p>
        </div>
      ) : null}

      {plan.noSpecimen.length > 0 ? (
        <p className="mt-sm text-caption text-ink-muted">
          No specimen needed: {plan.noSpecimen.join(", ")}
        </p>
      ) : null}

      {pending.length > 0 ? (
        <p className="mt-sm text-caption text-ink-muted">
          Still reading the tests in {pending.map((chosen) => chosen.name).join(", ")}…
        </p>
      ) : null}

      {unreadable.length > 0 ? (
        <p className="mt-sm text-caption font-semibold text-warning">
          Could not read the tests in {unreadable.map((chosen) => chosen.name).join(", ")}, so their
          specimens are not counted here.
        </p>
      ) : null}

      {/* The server plans the tubes when the order is written, and a tube
          already waiting for this patient can take another test — so this is
          what the order asks for, not a promise about how many labels will
          print (docs/PHASES.md §16). */}
      <p className="mt-sm text-caption text-ink-muted">
        Planned when the order is placed. Tests sharing a specimen type share one tube.
      </p>
    </Surface>
  );
}
