import { MAX_REQUEST_DELAY, REQUEST_DELAY_STORAGE_KEY } from "./constants";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));

  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    data,
  };
}

async function loadModule() {
  vi.resetModules();

  return import("./request-delay.js");
}

describe("request delay", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("normalizeRequestDelay", () => {
    it("returns 0 for invalid, zero, or negative values", async () => {
      const { normalizeRequestDelay } = await loadModule();

      expect(normalizeRequestDelay(undefined)).toBe(0);
      expect(normalizeRequestDelay(null)).toBe(0);
      expect(normalizeRequestDelay("abc")).toBe(0);
      expect(normalizeRequestDelay(NaN)).toBe(0);
      expect(normalizeRequestDelay(-500)).toBe(0);
      expect(normalizeRequestDelay(0)).toBe(0);
    });

    it("rounds and clamps to the max delay", async () => {
      const { normalizeRequestDelay } = await loadModule();

      expect(normalizeRequestDelay("1000")).toBe(1000);
      expect(normalizeRequestDelay(250.6)).toBe(251);
      expect(normalizeRequestDelay(MAX_REQUEST_DELAY * 2)).toBe(
        MAX_REQUEST_DELAY
      );
    });
  });

  it("reads the initial delay from sessionStorage", async () => {
    vi.stubGlobal(
      "sessionStorage",
      createMemoryStorage({ [REQUEST_DELAY_STORAGE_KEY]: "1500" })
    );

    const { getRequestDelay } = await loadModule();

    expect(getRequestDelay()).toBe(1500);
  });

  it("persists the delay and removes the key when set to 0", async () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("sessionStorage", storage);

    const { getRequestDelay, setRequestDelay } = await loadModule();

    expect(setRequestDelay(2000)).toBe(2000);
    expect(getRequestDelay()).toBe(2000);
    expect(storage.data.get(REQUEST_DELAY_STORAGE_KEY)).toBe("2000");

    expect(setRequestDelay(0)).toBe(0);
    expect(storage.data.has(REQUEST_DELAY_STORAGE_KEY)).toBe(false);
  });

  it("keeps working in memory when sessionStorage is not available", async () => {
    const { getRequestDelay, setRequestDelay } = await loadModule();

    expect(getRequestDelay()).toBe(0);

    setRequestDelay(800);

    expect(getRequestDelay()).toBe(800);
  });
});
