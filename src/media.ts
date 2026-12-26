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
  MEDIA_IMAGE_GENERATION_ENABLED?: string; MEDIA_FREE_PLAN_CONFIRMED?: string;
}
export function getMediaReadiness(config: MediaProviderConfig = {}) {
  const falConfigured = Boolean(config.FAL_API_KEY?.trim() && config.FAL_VIDEO_MODEL?.trim());
  const runwayConfigured = Boolean(config.RUNWAY_API_KEY?.trim());
  const replicateConfigured = Boolean(config.REPLICATE_API_TOKEN?.trim() && (config.REPLICATE_VIDEO_MODEL?.trim() || config.REPLICATE_VIDEO_VERSION?.trim()));
  void new FalVideoProvider({ apiKey: config.FAL_API_KEY, modelId: config.FAL_VIDEO_MODEL });
  void new RunwayVideoProvider({ apiKey: config.RUNWAY_API_KEY });
  void new ReplicateVideoProvider({ apiToken: config.REPLICATE_API_TOKEN, model: config.REPLICATE_VIDEO_MODEL, version: config.REPLICATE_VIDEO_VERSION });
  const imageGenerationEnabled = config.MEDIA_IMAGE_GENERATION_ENABLED === "true" &&
    config.MEDIA_FREE_PLAN_CONFIRMED === "true";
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
    canSubmitGeneration: false, canRenderMedia: false, canComposeVideoLocally: true, canGenerateImages: imageGenerationEnabled,
    capabilities: [
      { kind: "image" as const, available: imageGenerationEnabled, operations: ["text-to-image"], note: imageGenerationEnabled ? "Cloudflare FLUX image generation is enabled; no EPLER AI daily quota is applied, but provider/account limits still apply." : "Cloudflare FLUX image generation is implemented but remains locked until the owner verifies the no-charge account configuration and enables the feature flag." },
      { kind: "video" as const, available: false, operations: ["local-storyboard-composition", "text-to-video", "image-to-video"],
        note: "AI-image-assisted storyboard-to-WebM composition is available: generate a still image for each scene with the gated FLUX route, then animate and compose locally. This is not AI-generated moving footage. Hosted text-to-video and image-to-video models remain disabled because no reliable zero-charge compute runtime is available." },
      { kind: "audio" as const, available: false, operations: ["voiceover", "music", "sound-effects", "caption-alignment"], note: "No audio provider adapter has been connected." }
    ],
    requiredNextSteps: [
      "Keep paid fal.ai, Runway, and Replicate dispatch disabled under the free-only policy.",
      "Evaluate open-weight video models only against an available free compute runtime; do not assume a free model means free inference.",
      "Retain local browser composition as the zero-provider fallback and test performance on the target Android phone.",
      "Revisit hosted AI video only when a provider offers documented, enforceable no-charge limits and acceptable reliability."
    ]
  };
}
