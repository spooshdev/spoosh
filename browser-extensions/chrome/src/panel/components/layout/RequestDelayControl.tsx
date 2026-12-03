import {
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  type Component,
} from "solid-js";

import { useStore } from "../../store";
import {
  MAX_REQUEST_DELAY,
  REQUEST_DELAY_PRESETS,
} from "../../../shared/constants";
import { formatRequestDelay } from "../../../shared/request-delay";

export const RequestDelayControl: Component = () => {
  const store = useStore();
  const [isOpen, setIsOpen] = createSignal(false);
  const [customValue, setCustomValue] = createSignal("");
  let containerRef: HTMLDivElement | undefined;

  const delay = () => store.state.requestDelay;
  const isActive = () => delay() > 0;

  const isVisible = () =>
    store.state.requestDelaySupported &&
    store.state.connectionState === "connected";

  const handleOutsideClick = (e: MouseEvent) => {
    if (containerRef?.contains(e.target as Node)) return;

    setIsOpen(false);
  };

  onMount(() => document.addEventListener("mousedown", handleOutsideClick));
  onCleanup(() =>
    document.removeEventListener("mousedown", handleOutsideClick)
  );

  const selectDelay = (ms: number) => {
    store.setRequestDelay(ms);
    setIsOpen(false);
  };

  const applyCustomDelay = (e: SubmitEvent) => {
    e.preventDefault();

    const ms = Math.round(Number(customValue()));

    if (!Number.isFinite(ms) || ms < 0) return;

    selectDelay(Math.min(ms, MAX_REQUEST_DELAY));
    setCustomValue("");
  };

  return (
    <Show when={isVisible()}>
      <div ref={containerRef} class="relative">
        <button
          class={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors ${
            isActive()
              ? "bg-spoosh-warning/20 text-spoosh-warning"
              : "text-spoosh-text-muted hover:text-spoosh-text hover:bg-spoosh-bg"
          }`}
          onClick={() => setIsOpen((v) => !v)}
          title={
            isActive()
              ? `Network requests are delayed by ${delay()}ms`
              : "Delay network requests"
          }
        >
          <ClockIcon />
          <span>{isActive() ? formatRequestDelay(delay()) : "Delay"}</span>
        </button>

        <Show when={isOpen()}>
          <div class="absolute bottom-full right-0 mb-1 w-48 p-2 rounded border border-spoosh-border bg-spoosh-surface shadow-lg z-50">
            <div class="text-[11px] text-spoosh-text-muted mb-1.5">
              Delay network requests
            </div>

            <div class="grid grid-cols-3 gap-1">
              <For each={REQUEST_DELAY_PRESETS}>
                {(ms) => (
                  <button
                    class={`px-1.5 py-1 text-xs rounded border transition-colors ${
                      delay() === ms
                        ? "border-spoosh-primary bg-spoosh-primary/20 text-spoosh-primary"
                        : "border-spoosh-border text-spoosh-text hover:bg-spoosh-bg"
                    }`}
                    onClick={() => selectDelay(ms)}
                  >
                    {formatRequestDelay(ms)}
                  </button>
                )}
              </For>
            </div>

            <form
              class="flex items-center gap-1 mt-2"
              onSubmit={applyCustomDelay}
            >
              <input
                type="number"
                min="0"
                max={MAX_REQUEST_DELAY}
                step="100"
                placeholder="Custom (ms)"
                class="flex-1 min-w-0 bg-spoosh-bg text-spoosh-text text-xs rounded px-1.5 py-1 border border-spoosh-border focus:outline-none focus:ring-1 focus:ring-spoosh-primary"
                value={customValue()}
                onInput={(e) => setCustomValue(e.currentTarget.value)}
              />
              <button
                type="submit"
                class="px-2 py-1 text-xs rounded bg-spoosh-primary text-white"
              >
                Set
              </button>
            </form>

            <div class="text-[10px] text-spoosh-text-muted mt-1.5 leading-snug">
              Kept for this tab until it is closed, also after reload.
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
};

const ClockIcon: Component = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
