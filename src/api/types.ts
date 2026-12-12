// Shapes of API responses. Request bodies are typed from the generated schema.

export type ConfiguredStatus = 'draft' | 'active' | 'paused' | 'archived';
export type Objective = 'sales' | 'traffic' | 'leads' | 'awareness';
export type Ratio = 'square' | 'portrait' | 'landscape' | 'story';
export type CallToAction = 'shop_now' | 'learn_more' | 'sign_up' | 'contact_us' | 'book_now' | 'whatsapp';

export interface Effective {
  state: 'draft' | 'paused' | 'archived' | 'ended' | 'scheduled' | 'in_review' | 'rejected' | 'publishing' | 'error' | 'active';
  reason: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface Campaign {
  id: string;
  name: string;
  objective: Objective;
  status: ConfiguredStatus;
  spendCap: string | null;
  startsAt: string | null;
  endsAt: string | null;
  effective: Effective;
}

export interface Location {
  type: 'country' | 'state' | 'city' | 'pincode';
  /** Country "IN", state "IN-MH", city "IN-MH:Mumbai", or a PIN code. */
  value: string;
  label?: string;
}

export type AssetFile = 'original' | Ratio | 'thumb';

export interface Audience {
  version: 1;
  locations: Location[];
  ageMin: number;
  ageMax: number;
  gender: 'all' | 'male' | 'female';
  languages: string[];
  interests: string[];
  /** Search words to target (Amazon manual targeting). Empty: automatic. */
  keywords?: string[];
  /** Saved network audiences (customer lists, lookalikes) the ad set reaches there. */
  customAudiences?: { networkKey: string; id: string; name: string }[];
}

/** A Meta Pixel (website purchases) or a catalog product set (catalog ads). */
export type PurchaseSource =
  | { kind: 'pixel'; pixelId: string }
  | { kind: 'catalog'; catalogId: string; productSetId: string };

export interface AdSet {
  id: string;
  campaignId: string;
  name: string;
  status: ConfiguredStatus;
  budgetType: 'daily' | 'lifetime';
  /** Micros: 1 rupee is 1,000,000. */
  budget: string;
  startsAt: string | null;
  endsAt: string | null;
  audience: Audience;
  bidStrategy: 'auto' | 'cpc_cap' | 'cpm' | 'target_cpa' | 'target_roas';
  bidAmount: string | null;
  networks: { key: string; budgetPercent: number | null }[];
  /** For a target return on Meta (its minimum return): where Meta counts purchases. */
  purchaseSource?: PurchaseSource | null;
  /** On an automatic split: the shares the budget allocator set (null: even). */
  autoSplit?: Record<string, number> | null;
  effective: Effective;
}

export interface AdContent {
  assetIds: string[];
  headlines: string[];
  primaryText: string;
  description: string;
  cta: CallToAction;
  destinationUrl: string;
  utm: Record<string, string>;
  /** Products advertised on Amazon: a seller SKU or an ASIN. */
  products?: { sku?: string; asin?: string }[];
}

export interface Ad {
  id: string;
  adSetId: string;
  name: string;
  status: ConfiguredStatus;
  current: AdContent & { id: string; number: number; reviewState: 'draft' | 'in_review' | 'approved' | 'rejected' };
  liveVersionId: string | null;
  effective: Effective;
  deliveries: {
    network: string;
    networkKey: string;
    state: 'queued' | 'in_network_review' | 'live' | 'rejected' | 'error';
    reason: string | null;
    versionId: string;
    syncedAt: string | null;
  }[];
}

export interface Crop {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface AssetIssue {
  network: string;
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export interface Asset {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  variants: { ratio: Ratio; crop: Crop; width: number; height: number }[];
  archived: boolean;
  updatedAt: string;
  /** Public Azure addresses, or API paths when files are served by the API. */
  urls: Record<AssetFile, string>;
  issues: AssetIssue[];
  usedBy?: { adId: string; adName: string }[];
}

export interface Network {
  key: string;
  name: string;
  minDailyBudget: string;
  maxHeadlines: number;
  headlineMaxLength: number;
  primaryTextMaxLength: number;
  descriptionMaxLength: number;
  maxMedia: number;
  imageRatios: Ratio[];
  minImageSide: number;
  recommendedImageSide: number;
  objectives?: Objective[];
  callsToAction?: CallToAction[];
  needsConnection?: boolean;
  minHeadlines?: number;
  requiresDescription?: boolean;
  /** Ads name products (SKU or ASIN) instead of images and text (Amazon). */
  requiresProducts?: boolean;
  usesCreative?: boolean;
}

/** One network and what it still needs, from Settings ▸ Connections. */
export interface Connection {
  networkKey: string;
  name: string;
  /** built_in: nothing to connect. oyklane: set up from the Oyklane store admin. direct: ids entered here. */
  via: 'built_in' | 'oyklane' | 'direct' | 'managed';
  ready: boolean;
  summary: string;
  action: string | null;
  setupUrl: string | null;
  /** What direct sellers add or accept: Oyklane's Meta Business ID or Google manager account ID. */
  partnerId: string | null;
  /** Direct sellers enter a Page ID too (Meta). */
  needsPage: boolean;
  /** Connected by signing in with the network (Google), not by entering ids. */
  signIn: boolean;
  account: { id: string; name: string | null; currency: string | null; timezone: string | null } | null;
  page: { id: string; name: string | null; ready: boolean } | null;
  instagramId: string | null;
  checkedAt: string | null;
}

/** Spend and CPC/CPM are micros; CTR is a percent. */
export interface InsightNumbers {
  spend: string;
  impressions: number;
  clicks: number;
  ctr: number | null;
  cpc: string | null;
  cpm: string | null;
  /** Purchases, as the network counts them. */
  conversions: number;
  conversionValue: string;
  /** Purchase value per unit spent. */
  roas: number | null;
  cpa: string | null;
}

/** A campaign, ad set or ad the seller made in the network itself. */
export interface ImportedItem {
  networkKey: string;
  madeIn: string;
  kind: 'campaign' | 'ad_set' | 'ad';
  externalId: string;
  parentId: string | null;
  campaignId: string;
  name: string;
  status: 'active' | 'paused' | 'archived';
  networkStatus: string;
  objective: string | null;
  budget: { type: 'daily' | 'lifetime'; amount: string } | null;
  startsAt: string | null;
  endsAt: string | null;
  details: { audience?: string | null; thumbnailUrl?: string | null; headline?: string | null; text?: string | null; link?: string | null; review?: string };
}

export interface BreakdownRow {
  label: string;
  spend: string;
  impressions: number;
  reach: number;
  clicks: number;
  conversions: number;
  conversionValue: string;
}

export interface PixelEvents {
  id: string;
  name: string;
  lastFiredAt: string | null;
  events: { name: string; count: number }[];
}

export interface AudienceRow {
  id: string;
  name: string;
  type: string;
  sizeLow: number | null;
  sizeHigh: number | null;
  status: string | null;
}

export interface Insights {
  currency: string | null;
  items: (InsightNumbers & { id: string; networks: (InsightNumbers & { networkKey: string })[] })[];
}

/** How the business shows in ads that need it (Google). */
export interface BusinessProfile {
  businessName: string | null;
  logoAssetId: string | null;
  /** What the business sells; stores may choose not to show a category. */
  category?: string | null;
}

/** A Google Ads account the seller's Google sign-in can advertise with. */
export interface SignInChoice {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  via: string | null;
  test: boolean;
}

/** A website with the Oyk Tag. */
export interface TrackedSite {
  id: string;
  name: string;
  domains: string[];
  tagId: string;
  metaPixelId: string | null;
  forwardMeta: boolean;
  forwardGoogle: boolean;
  /** Set for the linked Oyklane store's orders, which the store sends itself (no tag). */
  oyklaneStoreId: string | null;
  lastEventAt: string | null;
  createdAt: string;
  /** What to paste into the website's <head>. */
  snippet: string;
}

export type Channel = 'meta' | 'google' | 'oyklane' | 'search' | 'social' | 'email' | 'referral' | 'direct';

export interface TrackingSummary {
  events: { name: string; count: number; visitors: number }[];
  conversions: { channel: Channel; purchases: number; value: string; leads: number; visitors: number }[];
  byAd: { adId: string; purchases: number; value: string; leads: number }[];
  daily: { date: string; visitors: number; purchases: number; value: string }[];
  /** Paid orders sent by a linked Oyklane store. */
  confirmed: { purchases: number; value: string };
}

export interface TrackedEventRow {
  eventId: string;
  name: string;
  url: string;
  channel: Channel;
  value: string | null;
  currency: string | null;
  orderId: string | null;
  receivedAt: string;
}

export type Segments = Record<'visitors_30d' | 'viewers_30d' | 'cart_abandoners_14d' | 'purchasers_180d', number>;
