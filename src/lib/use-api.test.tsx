// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

import { answersChanged } from "./query-client";
import { useApi } from "./use-api";

const { apiRequest } = vi.hoisted(() => ({
  apiRequest: vi.fn<(path: string, options: { signal: AbortSignal }) => Promise<unknown>>(),
}));
vi.mock("./api-client", () => ({ apiRequest }));

const answer = (data: unknown) => () => Promise.resolve({ data });
const pause = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

describe("useApi", () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockImplementation(answer("first"));
  });
  afterEach(cleanup);

  it("asks once for two parts of a page wanting the same thing", async () => {
    const { result } = renderHook(() => [
      useApi("/a", { query: { page: 1, search: "" } }),
      useApi("/a", { query: { page: "1" } }),
    ]);
    await waitFor(() =>
      expect(result.current.map((part) => part.data)).toEqual(["first", "first"]),
    );
    expect(apiRequest).toHaveBeenCalledOnce();
  });

  it("asks nothing without a path, even when told to reload", async () => {
    const { result } = renderHook(() => useApi(null));
    act(() => result.current.reload());
    await pause(10);
    expect(apiRequest).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it("shows the last answer when opened again, then the new one", async () => {
    const first = renderHook(() => useApi("/a"));
    await waitFor(() => expect(first.result.current.data).toBe("first"));
    first.unmount();

    apiRequest.mockImplementation(answer("second"));
    const { result } = renderHook(() => useApi("/a"));
    expect(result.current.data).toBe("first");
    await waitFor(() => expect(result.current.data).toBe("second"));
  });

  it("never shows a closed screen's answer from before a save", async () => {
    const first = renderHook(() => useApi("/a"));
    await waitFor(() => expect(first.result.current.data).toBe("first"));
    first.unmount();

    act(() => answersChanged());
    const { result } = renderHook(() => useApi("/a"));
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toBe("first"));
  });

  it("asks an open screen again once after a save of several steps", async () => {
    const { result } = renderHook(() => useApi("/a"));
    await waitFor(() => expect(result.current.data).toBe("first"));

    apiRequest.mockImplementation(answer("second"));
    act(() => {
      answersChanged();
      answersChanged();
    });
    await waitFor(() => expect(result.current.data).toBe("second"));
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("does not ask twice when the screen reloads itself after its save", async () => {
    const { result } = renderHook(() => useApi("/a"));
    await waitFor(() => expect(result.current.data).toBe("first"));

    act(() => {
      answersChanged();
      result.current.reload();
    });
    await pause(400);
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("drops an answer that was on its way before the save", async () => {
    let early: (value: unknown) => void = () => undefined;
    apiRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          early = resolve;
        }),
    );
    const { result } = renderHook(() => useApi("/a"));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledOnce());

    apiRequest.mockImplementation(answer("after"));
    act(() => answersChanged());
    expect(apiRequest.mock.calls[0]?.[1].signal.aborted).toBe(true);
    early({ data: "before" });
    await waitFor(() => expect(result.current.data).toBe("after"));
  });
});
