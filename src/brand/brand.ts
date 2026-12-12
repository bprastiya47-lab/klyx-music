import brandJson from './brand.json';
import packageJson from '../../package.json';

export const APP_VERSION: string = packageJson.version || '10.0.0';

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
    readonly connect: string;
    readonly voice: string;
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
  readonly socialLinks: {
    readonly youtube: BrandSocialChannel;
    readonly tiktok: BrandSocialChannel;
    readonly instagram: BrandSocialChannel;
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

export interface BrandSocialChannel {
  readonly label: string;
  readonly action: 'Subscribe' | 'Follow';
  readonly handle: string;
  readonly url: string;
  readonly description: string;
}

export const BRAND: BrandConfig = brandJson as BrandConfig;

/**
 * Default native OAuth callback scheme.
 * Intentionally stays `'takt'` (`takt://auth`) so Google OAuth SHA-1 and Supabase
 * Redirect URLs remain unbroken, while Android & Electron accept `takt://`, `klyx://`, and `refourx://`.
 */
export const OAUTH_NATIVE_SCHEME: string = BRAND.schemes.defaultOAuthScheme;

export function getFeatureName(key: keyof BrandConfig['features']): string {
  return BRAND.features[key];
}

export function getBrandSocialLinks(): ReadonlyArray<
  BrandSocialChannel & { readonly id: 'youtube' | 'tiktok' | 'instagram' }
> {
  return [
    { id: 'youtube', ...BRAND.socialLinks.youtube },
    { id: 'tiktok', ...BRAND.socialLinks.tiktok },
    { id: 'instagram', ...BRAND.socialLinks.instagram },
  ];
}

export function isAcceptedNativeScheme(schemeWithoutColon: string): boolean {
  const normalized = schemeWithoutColon.toLowerCase().replace(/:$/, '');
  return BRAND.schemes.acceptedSchemes.includes(normalized);
}

export function buildBrandShareFooter(): string {
  return `${BRAND.name} — ${BRAND.tagline}`;
}
