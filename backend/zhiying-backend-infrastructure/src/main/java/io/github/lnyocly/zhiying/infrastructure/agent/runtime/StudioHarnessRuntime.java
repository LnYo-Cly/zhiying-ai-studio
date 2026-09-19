package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;

/**
 * Per-slice Harness execution context exposed to host tools. The adapter's
 * open() receives the context per execution; SliceSession publishes it for the
 * duration of run() so tool executors can resolve management calls without the
 * domain layer depending on ai4j types.
 */
public final class StudioHarnessRuntime {

    private static final ThreadLocal<HarnessExecutionContext> CURRENT = new ThreadLocal<>();

    private StudioHarnessRuntime() {
    }

    public static void set(HarnessExecutionContext context) {
        CURRENT.set(context);
    }

    public static HarnessExecutionContext get() {
        return CURRENT.get();
    }

    public static void clear() {
        CURRENT.remove();
    }
}
