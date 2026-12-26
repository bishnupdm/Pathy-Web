"use client";

import { Building, Check } from "lucide-react";

import { ALL_BRANCHES, useBranch } from "@/lib/branch-context";
import { Menu, MenuChevron, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";

/**
 * Which branch the operator is working in — docs/DESIGN.md §15, §63.
 *
 * Shell context rather than a filter re-declared on six screens.
 *
 * ## It offers a choice, it does not grant one
 *
 * The list is **this membership's authorised branches**, which is a smaller
 * and different set from the laboratory's branches at `GET /branches`. And
 * the server confines every result to that grant regardless of what is
 * sent, so this narrows what is asked for and never widens what is allowed
 * (docs/MULTI_TENANCY.md §11).
 *
 * Hidden entirely when the membership holds one branch — there is nothing
 * to choose, which is what every screen already decided for itself.
 */
export function BranchSelector() {
  const { branchId, setBranchId, branches, selected, canChoose } = useBranch();

  if (!canChoose) return null;

  const label = selected?.name ?? "All branches";

  return (
    <Menu
      label={`Branch: ${label}`}
      trigger={
        <>
          <Building aria-hidden="true" className="size-4 shrink-0" />
          {/* A phone has room for the code, and needs it only when the lists
              are narrowed to one branch. */}
          <span className="hidden max-w-[160px] truncate tablet:inline">{label}</span>
          {selected ? (
            <span className="font-mono text-caption tablet:hidden">{selected.code}</span>
          ) : null}
          <MenuChevron />
        </>
      }
    >
      <MenuLabel>Work in</MenuLabel>

      <MenuItem onSelect={() => setBranchId(ALL_BRANCHES)}>
        <Tick selected={branchId === ALL_BRANCHES} />
        All branches
      </MenuItem>

      <MenuSeparator />

      {branches.map((branch) => (
        <MenuItem key={branch.id} onSelect={() => setBranchId(branch.id)}>
          <Tick selected={branchId === branch.id} />
          <span className="min-w-0 flex-1 truncate">{branch.name}</span>
          <span className="font-mono text-caption text-ink-muted">{branch.code}</span>
        </MenuItem>
      ))}
    </Menu>
  );
}

/**
 * The selected marker.
 *
 * A fixed-width slot whether or not it is ticked, so the labels line up —
 * and `aria-hidden`, because the menu item's selected state is what a screen
 * reader should hear, not a tick character.
 */
function Tick({ selected }: { selected: boolean }) {
  return (
    <span aria-hidden="true" className="flex w-4 shrink-0 justify-center">
      {selected ? <Check className="size-4 text-primary" /> : null}
    </span>
  );
}
