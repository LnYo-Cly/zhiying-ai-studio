// jsdom 不实现 matchMedia；shadcn Sidebar/use-mobile 等在 mount 时调用。
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

// jsdom 不实现 ResizeObserver；react-resizable-panels 在 mount 时调用。
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() { return undefined; }
    unobserve() { return undefined; }
    disconnect() { return undefined; }
  }
  (globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;
}

// jsdom 不实现 getAnimations；base-ui ScrollArea（AI Elements conversation）在 mount 时调用。
if (typeof window !== "undefined" && typeof window.Element !== "undefined" && !Element.prototype.getAnimations) {
  Object.defineProperty(Element.prototype, "getAnimations", { writable: true, value: () => [] });
}

// jsdom 不实现 IntersectionObserver；embla-carousel（ui carousel）在 mount 时调用。
if (typeof globalThis.IntersectionObserver === "undefined") {
  class IntersectionObserverStub {
    observe() { return undefined; }
    unobserve() { return undefined; }
    disconnect() { return undefined; }
    takeRecords() { return []; }
    root = null;
    rootMargin = "";
    thresholds = [];
  }
  (globalThis as Record<string, unknown>).IntersectionObserver = IntersectionObserverStub;
}
