/** Supported provider identifiers shared by the permission request API and UI. */
export const CONNECTED_PROVIDERS = [
  "facebook", "instagram", "threads", "tiktok", "messenger", "whatsapp", "telegram",
  "gmail", "outlook", "shopee", "tiktok-shop", "lazada", "shopify", "amazon-seller",
  "ebay", "etsy", "youtube", "pinterest", "x", "linkedin",
  "coinsph", "maya", "gcash", "binance", "bybit", "okx", "kraken", "coinbase", "interactive-brokers", "etoro"
] as const;

export type ConnectedProvider = typeof CONNECTED_PROVIDERS[number];

/** Three accounts is a product target, not a provider-enforced promise. */
export const DEFAULT_ACCOUNT_CAPACITY_TARGET = 3;

export function isConnectedProvider(value: string): value is ConnectedProvider {
  return (CONNECTED_PROVIDERS as readonly string[]).includes(value);
}
