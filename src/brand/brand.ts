import brandJson from './brand.json';

export interface BrandConfig {
  readonly name: string;
  readonly shortName: string;
  readonly fullName: string;
  readonly tagline: string;
  readonly heroHeadline: string;
  readonly description: string;
  readonly features: {
    readonly social: string;
    readonly studio: string;
    readonly listen: string;
    readonly cam: string;
    readonly hub: string;
    readonly lingkar: string;
    readonly wrapped: string;
  };
  readonly colors: {
    readonly accent: string;
    readonly accentHover: string;
    readonly background: string;
    readonly surface: string;
    readonly ink: string;
    readonly foreground: string;
  };
  readonly media?: {
    readonly entryVideoLocal: string;
    readonly entryVideoFallback: string;
  };
  readonly schemes: {
    readonly defaultOAuthScheme: string;
    readonly acceptedSchemes: readonly string[];
  };
  readonly internal: {
    readonly appId: string;
    readonly legacyProductName: string;
    readonly nsisGuid: string;
    readonly notificationChannelId: string;
    readonly storagePrefix: string;
    readonly productionOrigin: string;
  };
}

export const BRAND: BrandConfig = brandJson;

/**
 * Default native OAuth callback scheme.
 * Intentionally stays `'takt'` (`takt://auth`) until the owner adds `klyx://auth`
 * to Supabase Redirect URLs, while Android & Electron accept BOTH `takt://` and `klyx://`.
 */
export const OAUTH_NATIVE_SCHEME: string = BRAND.schemes.defaultOAuthScheme;

export function getFeatureName(key: keyof BrandConfig['features']): string {
  return BRAND.features[key];
}

export function isAcceptedNativeScheme(schemeWithoutColon: string): boolean {
  const normalized = schemeWithoutColon.toLowerCase().replace(/:$/, '');
  return BRAND.schemes.acceptedSchemes.includes(normalized);
}

export function buildBrandShareFooter(): string {
  return `${BRAND.name} — ${BRAND.tagline}`;
}
