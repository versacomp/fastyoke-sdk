/**
 * Typed error surface for `@fastyoke/next`.
 *
 * `TierRefusalError` is the forward-compat hook for a future
 * commercial-tier gating feature. When the platform returns a 402 with a body
 * shaped `{ current_tier, required_tier, feature }`, the wrapper
 * converts it into this exception so user code can `catch` and
 * render an upgrade CTA without parsing the body manually.
 *
 * The SDK doesn't ship the conversion path yet (a future release lands the
 * 402 surface). The class definition lives here now so consumers
 * can pin their `instanceof` checks before that lands.
 */

/**
 * Thrown by `@fastyoke/next` when the platform refuses an action
 * because the tenant's commercial tier doesn't include the requested
 * feature. A future release fills in the conversion from a 402 fetch
 * response; until then this class is exported but never instantiated
 * by the wrapper itself.
 */
export class TierRefusalError extends Error {
  /** Tier the tenant is currently on, e.g. `"hobby"` or `"pro"`. */
  public readonly currentTier: string;
  /** Minimum tier required for the refused feature. */
  public readonly requiredTier: string;
  /**
   * Stable identifier of the gated feature, e.g. `"pr_sandboxes"`.
   * Mirrors the keys in the tier matrix.
   */
  public readonly feature: string;

  constructor(args: { currentTier: string; requiredTier: string; feature: string; message?: string }) {
    super(
      args.message
        ?? `tier '${args.currentTier}' does not include '${args.feature}'; upgrade to '${args.requiredTier}'`,
    );
    this.name = 'TierRefusalError';
    this.currentTier = args.currentTier;
    this.requiredTier = args.requiredTier;
    this.feature = args.feature;
  }
}
