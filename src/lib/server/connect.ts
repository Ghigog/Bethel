import { cliStatus } from "./cli";
import { getSecret, planToken, provider } from "./settings";

/** Everything the Claude setup panel needs. */
export function connectProps(fresh = false) {
  const stored = getSecret("anthropic_api_key");
  const fromEnv = !stored && !!(process.env.BETHEL_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY);
  const token = planToken();
  return {
    provider: provider(),
    cli: cliStatus(fresh),
    apiStatus: fromEnv || !!stored,
    hint: stored ? `${stored.slice(0, 10)}…${stored.slice(-4)}` : null,
    fromEnv,
    tokenHint: token ? token.slice(-4) : null,
  };
}
