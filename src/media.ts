/**
 * EPLER AI media provider readiness. Paid generation remains disabled until
 * authentication, approval, durable dispatch, and private artifact storage exist.
 */
import { FalVideoProvider } from "./providers/fal";
import { RunwayVideoProvider } from "./providers/runway";
import { ReplicateVideoProvider } from "./providers/replicate";
import { DAILY_IMAGE_LIMIT } from "./media-generation";
export type MediaKind = "image" | "video" | "audio";
export interface MediaCapability { kind: MediaKind; available: boolean; operations: string[]; note: string; }
export interface MediaProvider { readonly id: string; getCapabilities(): MediaCapability[]; }
export class UnconfiguredMediaProvider implements MediaProvider {
  readonly id = "unconfigured";
  getCapabilities(): MediaCapability[] {
    return [
      { kind: "image", available: false, operations: ["product-scene-generation", "image-editing"], note: "No image-generation provider has been connected." },
      { kind: "video", available: false, operations: ["text-to-video", "image-to-video", "video-editing", "render-export"], note: "Video generation and rendering are not enabled yet." },
      { kind: "audio", available: false, operations: ["voiceover", "music", "sound-effects", "caption-alignment"], note: "No authorized audio-generation provider has been connected." }
    ];
  }
}
export interface MediaProviderConfig {
  FAL_API_KEY?: string; FAL_VIDEO_MODEL?: string;
  RUNWAY_API_KEY?: string;
  REPLICATE_API_TOKEN?: string; REPLICATE_VIDEO_MODEL?: string; REPLICATE_VIDEO_VERSION?: string;
  MEDIA_FREE_PLAN_CONFIRMED?: string; MEDIA_GENERATION_ENABLED?: string; MEDIA_DB?: D1Database;
}
export async function getMediaReadiness(config: MediaProviderConfig = {}) {
  const falConfigured = Boolean(config.FAL_API_KEY?.trim() && config.FAL_VIDEO_MODEL?.trim());
  const runwayConfigured = Boolean(config.RUNWAY_API_KEY?.trim());
  const replicateConfigured = Boolean(config.REPLICATE_API_TOKEN?.trim() && (config.REPLICATE_VIDEO_MODEL?.trim() || config.REPLICATE_VIDEO_VERSION?.trim()));
  void new FalVideoProvider({ apiKey: config.FAL_API_KEY, modelId: config.FAL_VIDEO_MODEL });
  void new RunwayVideoProvider({ apiKey: config.RUNWAY_API_KEY });
  void new ReplicateVideoProvider({ apiToken: config.REPLICATE_API_TOKEN, model: config.REPLICATE_VIDEO_MODEL, version: config.REPLICATE_VIDEO_VERSION });
  const providers = [
    { id: "fal.ai", implemented: true, configured: falConfigured, operations: ["submit", "queue-status", "result-retrieval", "cancellation"] },
    { id: "Runway", implemented: true, configured: runwayConfigured, operations: ["text-to-video", "image-to-video", "video-to-video", "task-status", "cancellation"] },
    { id: "Replicate", implemented: true, configured: replicateConfigured, operations: ["model-predictions", "version-predictions", "prediction-status", "cancellation"] }
  ];
  const configuredCount = providers.filter(p => p.configured).length;
  let imageQuotaStorageReady = false;
  if (config.MEDIA_DB) {
    try {
      const table = await config.MEDIA_DB.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'media_usage_daily' LIMIT 1"
      ).first<{ name: string }>();
      imageQuotaStorageReady = table?.name === "media_usage_daily";
    } catch {
      imageQuotaStorageReady = false;
    }
  }
  const imageGenerationEnabled = config.MEDIA_FREE_PLAN_CONFIRMED === "true" &&
    config.MEDIA_GENERATION_ENABLED === "true" && imageQuotaStorageReady;
  return {
    service: "EPLER AI Media Studio",
    mode: imageGenerationEnabled ? "free-image-enabled-local-video" : configuredCount ? "providers-configured-awaiting-runtime" : "provider-adapters-ready",
    providers,
    providerAdapterCount: providers.length,
    dailyImageLimit: DAILY_IMAGE_LIMIT,
    imageQuotaPeriod: "UTC day",
    imageQuotaSharedAcross: ["image-generation", "image-editing"],
    imageQuotaStorageReady,
    configuredProviderCount: configuredCount,
    canCreateCampaignBriefs: true, canCreateStoryboards: true, canExportProjectFiles: true,
    canGenerateImages: imageGenerationEnabled, canCreateLocalVideo: true, canEnhanceLocalMedia: true,
    canSubmitGeneration: false, canRenderMedia: false,
    capabilities: [
      { kind: "image" as const, available: imageGenerationEnabled, operations: ["text-to-image"], note: imageGenerationEnabled ? "Free-plan Cloudflare FLUX image generation is enabled with a two-operation daily app limit shared by image generation and editing." : "Free-plan image generation and editing are disabled until the owner confirms the Workers Free plan, enables the feature, and the daily quota migration is applied." },
      { kind: "video" as const, available: false, operations: ["text-to-video", "image-to-video", "queue-status", "result-retrieval", "cancellation"],
        note: "External AI video rendering is disabled. The studio currently supports local slideshow creation and basic browser-side video correction without paid providers." },
      { kind: "audio" as const, available: false, operations: ["voiceover", "music", "sound-effects", "caption-alignment"], note: "No audio provider adapter has been connected." }
    ],
    requiredNextSteps: [
      "External paid video providers are intentionally disabled under the free-only policy; do not configure paid credentials.",
      ...(!imageQuotaStorageReady ? ["Apply migration 0025 to development D1 before enabling the guarded free image-generation route."] : []),
      "Keep image outputs in the browser until private no-card storage is separately verified; never upload without consent.",
      "Monitor Workers AI usage against the 10,000-neuron daily free allocation; requests fail closed on exhaustion on Workers Free.",
      "Keep all paid provider dispatch disabled unless the owner changes the free-only policy explicitly."
    ]
  };
}
