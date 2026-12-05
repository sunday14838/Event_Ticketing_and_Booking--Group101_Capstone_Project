export class Router {
  #routes = [];

  add(method, path, handler) {
    if (
      typeof method !== "string" ||
      typeof path !== "string" ||
      !path.startsWith("/") ||
      typeof handler !== "function"
    ) {
      throw new TypeError("A route requires an HTTP method, absolute path, and handler.");
    }

    const normalizedMethod = method.toUpperCase();
    const segments = path.split("/").filter(Boolean);

    if (this.#routes.some((route) =>
      route.method === normalizedMethod && route.path === path
    )) {
      throw new TypeError(`Route already registered: ${normalizedMethod} ${path}`);
    }

    this.#routes.push({
      method: normalizedMethod,
      path,
      segments,
      handler
    });

    return this;
  }

  match(method, pathname) {
    if (typeof method !== "string" || typeof pathname !== "string") {
      return null;
    }

    const requestedSegments = pathname.split("/").filter(Boolean);

    for (const route of this.#routes) {
      if (
        route.method !== method.toUpperCase() ||
        route.segments.length !== requestedSegments.length
      ) {
        continue;
      }

      const params = {};
      let matches = true;

      for (let index = 0; index < route.segments.length; index++) {
        const expected = route.segments[index];
        const actual = requestedSegments[index];

        if (expected.startsWith(":")) {
          try {
            params[expected.slice(1)] = decodeURIComponent(actual);
          } catch {
            matches = false;
            break;
          }
        } else if (expected !== actual) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return { handler: route.handler, params };
      }
    }

    return null;
  }
}

export function createRouter() {
  return new Router();
}
