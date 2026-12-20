/**
 * Create a request-scoped Worker environment that can use a short-lived
 * GitHub Actions token for this authenticated Imperator request only.
 * The token is intentionally non-enumerable and never mutates the shared env.
 */
export function createRequestScopedGitHubEnv(env, token) {
  if (token === null || token === undefined || token === "") return env;
  if (typeof token !== "string" ||
      token.length < 20 ||
      token.length > 500 ||
      !/^[\\x21-\\x7E]+$/.test(token)) {
    return null;
  }

  const scopedEnv = Object.create(env);
  Object.defineProperty(scopedEnv, "GITHUB_TOKEN", {
    value: token,
    enumerable: false,
    configurable: false,
    writable: false
  });
  return scopedEnv;
}
