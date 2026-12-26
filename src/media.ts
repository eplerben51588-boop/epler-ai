/**
 * EPLER AI media provider readiness. Paid generation remains disabled until
 * authentication, approval, durable dispatch, and private artifact storage exist.
 */
import { FalVideoProvider } from "./providers/fal";
import { RunwayVideoProvider } from "./providers/runway";
import { ReplicateVideoProvider } from "./providers/replicate";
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
  MEDIA_IMAGE_GENERATION_ENABLED?: string; MEDIA_FREE_PLAN_CONFIRMED?: string; MEDIA_DB_CONFIGURED?: boolean;
}
export function getMediaReadiness(config: MediaProviderConfig = {}) {
  const falConfigured = Boolean(config.FAL_API_KEY?.trim() && config.FAL_VIDEO_MODEL?.trim());
  const runwayConfigured = Boolean(config.RUNWAY_API_KEY?.trim());
  const replicateConfigured = Boolean(config.REPLICATE_API_TOKEN?.trim() && (config.REPLICATE_VIDEO_MODEL?.trim() || config.REPLICATE_VIDEO_VERSION?.trim()));
  void new FalVideoProvider({ apiKey: config.FAL_API_KEY, modelId: config.FAL_VIDEO_MODEL });
  void new RunwayVideoProvider({ apiKey: config.RUNWAY_API_KEY });
  void new ReplicateVideoProvider({ apiToken: config.REPLICATE_API_TOKEN, model: config.REPLICATE_VIDEO_MODEL, version: config.REPLICATE_VIDEO_VERSION });
  const imageGenerationEnabled = config.MEDIA_IMAGE_GENERATION_ENABLED === "true" &&
    config.MEDIA_FREE_PLAN_CONFIRMED === "true" && config.MEDIA_DB_CONFIGURED === true;
  const providers = [
    { id: "fal.ai", implemented: true, configured: falConfigured, operations: ["submit", "queue-status", "result-retrieval", "cancellation"] },
    { id: "Runway", implemented: true, configured: runwayConfigured, operations: ["text-to-video", "image-to-video", "video-to-video", "task-status", "cancellation"] },
    { id: "Replicate", implemented: true, configured: replicateConfigured, operations: ["model-predictions", "version-predictions", "prediction-status", "cancellation"] }
  ];
  const configuredCount = providers.filter(p => p.configured).length;
  return {
    service: "EPLER AI Media Studio",
    mode: configuredCount ? "providers-configured-awaiting-runtime" : "provider-adapters-ready",
    providers,
    providerAdapterCount: providers.length,
    configuredProviderCount: configuredCount,
    canCreateCampaignBriefs: true, canCreateStoryboards: true, canExportProjectFiles: true,
    canSubmitGeneration: false, canRenderMedia: false, canGenerateImages: imageGenerationEnabled,
    capabilities: [
      { kind: "image" as const, available: imageGenerationEnabled, operations: ["text-to-image"], note: imageGenerationEnabled ? "Bounded Cloudflare FLUX image generation is enabled under the free-plan gate." : "Cloudflare FLUX image generation is implemented but remains locked until the Free plan is confirmed, the owner enables the feature flag, and D1 quota storage is available." },
      { kind: "video" as const, available: false, operations: ["text-to-video", "image-to-video", "queue-status", "result-retrieval", "cancellation"],
        note: "Three video provider adapters are implemented. Generation remains disabled until approval, durable dispatch, cost limits, and storage are active." },
      { kind: "audio" as const, available: false, operations: ["voiceover", "music", "sound-effects", "caption-alignment"], note: "No audio provider adapter has been connected." }
    ],
    requiredNextSteps: [
      "Configure FAL_API_KEY and FAL_VIDEO_MODEL, RUNWAY_API_KEY, and REPLICATE_API_TOKEN plus a reviewed model or version using Worker secrets/variables.",
      "Provision D1 and a Queue/Workflow consumer with atomic job claiming and provider request persistence.",
      "Implement authenticated owner-scoped campaign approval, cost estimates, quotas, and private R2 artifact storage.",
      "Review each model's current input schema, output format, and pricing before allowing generation.",
      "Enable dispatch only after the exact campaign, provider/model, target accounts, and maximum spend have user approval."
    ]
  };
}
