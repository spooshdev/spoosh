import {
  createEventEmitter,
  createPluginExecutor,
  createStateManager,
  type SpooshPlugin,
} from "@spoosh/core";

const CACHED_KEY = "cached-key";

async function setupClient(delay: number) {
  vi.resetModules();

  const { devtool } = await import("./plugin.js");
  const { setRequestDelay } = await import("./request-delay.js");

  setRequestDelay(delay);

  const cachePlugin: SpooshPlugin = {
    name: "test:cache",
    operations: ["read"],
    middleware: async (context, next) =>
      context.queryKey === CACHED_KEY
        ? { data: "cached", status: 200 }
        : next(),
  };

  const plugin = devtool();
  const pluginExecutor = createPluginExecutor([plugin, cachePlugin]);
  const stateManager = createStateManager();
  const eventEmitter = createEventEmitter();

  plugin.setup?.({ stateManager, eventEmitter, pluginExecutor });

  const coreFetch = vi.fn().mockResolvedValue({ data: "fresh", status: 200 });

  const run = (queryKey: string, signal?: AbortSignal) => {
    const context = pluginExecutor.createContext({
      operationType: "read",
      path: "posts",
      method: "GET",
      queryKey,
      tags: [],
      requestTimestamp: Date.now(),
      request: { headers: {}, signal },
      temp: new Map(),
      stateManager,
      eventEmitter,
    });

    return pluginExecutor.executeMiddleware("read", context, coreFetch);
  };

  return { run, coreFetch };
}

describe("devtool request delay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      postMessage: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the delay before the network request", async () => {
    const { run, coreFetch } = await setupClient(1000);

    const promise = run("posts-key");

    await vi.advanceTimersByTimeAsync(999);
    expect(coreFetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(coreFetch).toHaveBeenCalledTimes(1);

    await expect(promise).resolves.toEqual({ data: "fresh", status: 200 });
  });

  it("does not delay when a middleware returns without fetching", async () => {
    const { run, coreFetch } = await setupClient(1000);

    await expect(run(CACHED_KEY)).resolves.toEqual({
      data: "cached",
      status: 200,
    });
    expect(coreFetch).not.toHaveBeenCalled();
  });

  it("stops waiting when the request is aborted during the delay", async () => {
    const { run, coreFetch } = await setupClient(1000);
    const abortController = new AbortController();

    const promise = run("posts-key", abortController.signal);

    await vi.advanceTimersByTimeAsync(100);
    expect(coreFetch).not.toHaveBeenCalled();

    abortController.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(coreFetch).toHaveBeenCalledTimes(1);
    await promise;
  });

  it("skips the delay when the request is already aborted", async () => {
    const { run, coreFetch } = await setupClient(1000);
    const abortController = new AbortController();
    abortController.abort();

    await run("posts-key", abortController.signal);

    expect(coreFetch).toHaveBeenCalledTimes(1);
  });

  it("fetches at once when the delay is off", async () => {
    const { run, coreFetch } = await setupClient(0);

    await run("posts-key");

    expect(coreFetch).toHaveBeenCalledTimes(1);
  });
});
