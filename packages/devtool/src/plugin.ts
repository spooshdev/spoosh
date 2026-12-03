import type {
  SpooshPlugin,
  SpooshResponse,
  PluginContext,
  RequestTracer,
  EventTracer,
  TraceOptions,
  TraceStage,
  DevtoolEvents,
  SubscriptionConnectEvent,
  SubscriptionConnectedEvent,
  SubscriptionMessageEvent,
  SubscriptionErrorEvent,
  SubscriptionDisconnectEvent,
  SubscriptionAccumulateEvent,
} from "@spoosh/core";
import { resolvePathString } from "@spoosh/core";

import { DevToolStore } from "./store";
import { ExtensionBridge } from "./extension-bridge";
import { getRequestDelay } from "./request-delay";
import type { DevToolConfig, DevToolInstanceApi } from "./types";
import type { DedupeMode } from "@spoosh/plugin-deduplication";

const DEFAULT_SENSITIVE_HEADERS = [
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
];

let globalStore: DevToolStore | null = null;
let globalExtensionBridge: ExtensionBridge | null = null;

export function devtool(
  config: DevToolConfig = {}
): SpooshPlugin<{ api: DevToolInstanceApi }> {
  const { enabled = true } = config;

  if (!enabled || typeof window === "undefined") {
    return {
      name: "spoosh:devtool",
      operations: ["read", "write", "pages", "queue", "subscription"],
    };
  }

  const sensitiveSet = new Set(
    (config.sensitiveHeaders ?? DEFAULT_SENSITIVE_HEADERS).map((h) =>
      h.toLowerCase()
    )
  );

  if (!globalStore) {
    globalStore = new DevToolStore({
      maxHistory: config.maxHistory,
      maxMessages: config.maxMessages,
    });
  }

  const store = globalStore;

  const createEventTracer = (plugin: string): EventTracer => ({
    emit: (msg, options) =>
      store.addEvent({
        plugin,
        message: msg,
        color: options?.color,
        queryKey: options?.queryKey,
        meta: options?.meta,
        timestamp: Date.now(),
      }),
  });

  const delayRequest = async (context: PluginContext): Promise<void> => {
    const delay = getRequestDelay();
    const signal = context.request.signal;

    if (delay === 0 || signal?.aborted) return;

    context.tracer?.("spoosh:devtool")?.log(`Request delayed by ${delay}ms`, {
      color: "warning",
    });

    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", finish);
        resolve();
      };

      const timer = setTimeout(finish, delay);
      signal?.addEventListener("abort", finish);
    });
  };

  return {
    name: "spoosh:devtool",
    operations: ["read", "write", "pages", "queue", "subscription"],
    priority: -100,

    middleware: async (context, next) => {
      const hasPendingPromise = context.stateManager.getPendingPromise(
        context.queryKey
      );

      if (hasPendingPromise) {
        const dedupePlugin = context.plugins?.get("spoosh:deduplication");
        const willBeDeduplicated = dedupePlugin?.isDedupeEnabled(
          context.operationType,
          context.pluginOptions as { dedupe?: DedupeMode } | undefined
        );

        if (willBeDeduplicated) {
          return next();
        }
      }

      const resolvedPath = resolvePathString(
        context.path,
        context.request.params as Record<string, string | number> | undefined
      );

      const trace = store.startTrace(context, resolvedPath);
      context.temp.set("devtool:traceId", trace.id);

      const createRequestTracer = (plugin: string): RequestTracer => {
        const step = (
          stage: TraceStage,
          msg: string,
          options?: TraceOptions
        ) => {
          trace.addStep(
            { plugin, stage, reason: msg, ...options },
            performance.now()
          );
        };

        return {
          return: (msg, options) => step("return", msg, options),
          log: (msg, options) => step("log", msg, options),
          skip: (msg, options) => step("skip", msg, options),
        };
      };

      context.tracer = createRequestTracer;

      let response: SpooshResponse<unknown, unknown> | undefined;

      try {
        response = await next();
      } catch (error) {
        const isAbortError =
          error instanceof Error &&
          (error.name === "AbortError" || error.message === "Aborted");

        const errorResponse = {
          error,
          aborted: isAbortError,
        } as SpooshResponse<unknown, unknown>;

        store.endTrace(trace.id, errorResponse);

        return errorResponse;
      }

      const isDebounced =
        response?.status === 0 &&
        response?.data === undefined &&
        !response?.error &&
        !response?.aborted;

      if (isDebounced) {
        store.discardTrace(trace.id);
        context.temp.delete("devtool:traceId");
      } else {
        store.endTrace(trace.id, response as SpooshResponse<unknown, unknown>);
      }

      return response;
    },

    setup(ctx) {
      ctx.eventTracer = createEventTracer;
      ctx.pluginExecutor.registerContextEnhancer((context) => {
        context.eventTracer = createEventTracer;
        context.beforeFetch = () => delayRequest(context);
      });

      const plugins = ctx.pluginExecutor
        .getPlugins()
        .map((p) => ({ name: p.name, operations: [...p.operations] }));
      store.setRegisteredPlugins(plugins);
      store.setStateManager(ctx.stateManager);
      store.setEventEmitter(ctx.eventEmitter);
      store.setSensitiveHeaders(sensitiveSet);

      if (!globalExtensionBridge) {
        globalExtensionBridge = new ExtensionBridge(store);
        globalExtensionBridge.init();
      }

      ctx.eventEmitter.on("invalidate", (tags: string[]) => {
        const affectedKeys = ctx.stateManager.getCacheEntriesByTags(tags);
        const listenerCounts = affectedKeys.map(({ key }) => ({
          key,
          count: ctx.stateManager.getSubscribersCount(key),
        }));

        store.recordInvalidation({
          tags,
          affectedKeys: listenerCounts,
          totalListeners: listenerCounts.reduce((sum, k) => sum + k.count, 0),
          timestamp: Date.now(),
        });
      });

      ctx.eventEmitter.on<DevtoolEvents["spoosh:devtool-event"]>(
        "spoosh:devtool-event",
        (event) => {
          store.addEvent(event);
        }
      );

      ctx.eventEmitter.on<{ queryKeys: string[] }>(
        "spoosh:queue-clear",
        ({ queryKeys }) => {
          store.discardTracesByQueryKeys(queryKeys);
        }
      );

      ctx.eventEmitter.on<{ queryKeys: string[] }>(
        "spoosh:queue-abort",
        ({ queryKeys }) => {
          store.discardTracesByQueryKeys(queryKeys);
        }
      );

      ctx.eventEmitter.on<DevtoolEvents["spoosh:request-complete"]>(
        "spoosh:request-complete",
        ({ context }) => {
          const traceId = context.temp.get("devtool:traceId") as
            | string
            | undefined;

          if (!traceId) return;

          const headers = context.request.headers as
            | Record<string, string>
            | undefined;

          if (headers && Object.keys(headers).length > 0) {
            store.setTraceHeaders(traceId, { ...headers });
          }

          const cacheEntry = context.stateManager.getCache(context.queryKey);

          if (cacheEntry?.meta && cacheEntry.meta.size > 0) {
            store.setTraceMeta(traceId, Object.fromEntries(cacheEntry.meta));
          }
        }
      );

      ctx.eventEmitter.on<SubscriptionConnectEvent>(
        "spoosh:subscription:connect",
        (event) => {
          store.startSubscription(event);
        }
      );

      ctx.eventEmitter.on<SubscriptionConnectedEvent>(
        "spoosh:subscription:connected",
        (event) => {
          store.updateSubscriptionStatus(event.subscriptionId, "connected");
        }
      );

      ctx.eventEmitter.on<SubscriptionMessageEvent>(
        "spoosh:subscription:message",
        (event) => {
          store.recordSubscriptionMessage(event);
        }
      );

      ctx.eventEmitter.on<SubscriptionErrorEvent>(
        "spoosh:subscription:error",
        (event) => {
          store.updateSubscriptionStatus(
            event.subscriptionId,
            "error",
            event.error
          );
        }
      );

      ctx.eventEmitter.on<SubscriptionDisconnectEvent>(
        "spoosh:subscription:disconnect",
        (event) => {
          store.endSubscription(event.subscriptionId);
        }
      );

      ctx.eventEmitter.on<SubscriptionAccumulateEvent>(
        "spoosh:subscription:accumulate",
        (event) => {
          store.updateSubscriptionAccumulatedData(
            event.queryKey,
            event.eventType,
            event.accumulatedData
          );
        }
      );
    },

    api() {
      return {
        devtools: {
          exportTraces: () => store.exportTraces(),
          clearTraces: () => store.clear(),
        },
      };
    },
  };
}
