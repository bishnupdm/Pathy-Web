// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { serverAnswered, serverSilent } from "@/lib/connection";
import { NeedsInternet } from "./needs-internet";

const at = (pathname: string, unconfirmed = false) => (
  <NeedsInternet pathname={pathname} unconfirmed={unconfirmed}>
    <p>{pathname}</p>
  </NeedsInternet>
);

afterEach(() => {
  cleanup();
  serverAnswered();
});

describe("a page opened with no internet", () => {
  it("leaves the page somebody is on, and holds back the next one", () => {
    const { rerender } = render(at("/patients"));
    act(() => serverSilent());
    screen.getByText("/patients");

    rerender(at("/bills"));
    expect(screen.queryByText("/bills")).toBeNull();
    screen.getByText("This page needs the internet");

    act(() => serverAnswered());
    screen.getByText("/bills");
  });

  it("holds back a page that opened before anybody knew", () => {
    const { rerender } = render(at("/patients"));
    act(() => serverSilent());
    rerender(at("/patients", true));
    screen.getByText("This page needs the internet");
  });
});
