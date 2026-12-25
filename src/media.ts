/**
 * EPLER AI media provider readiness. Paid generation remains disabled until
 * authentication, approval, durable dispatch, and private artifact storage exist.
 */
import { FalVideoProvider } from "./providers/fal";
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
export function getMediaReadiness(config: { FAL_API_KEY?: string; FAL_VIDEO_MODEL?: string } = {}) {
  const falConfigured = Boolean(config.FAL_API_KEY?.trim() && config.FAL_VIDEO_MODEL?.trim());
  const falAdapter = new FalVideoProvider({ apiKey: config.FAL_API_KEY, modelId: config.FAL_VIDEO_MODEL });
  void falAdapter;
  const capabilities: MediaCapability[] = [
    { kind: "image", available: false, operations: ["product-scene-generation", "image-editing"], note: "An image provider has not been configured." },
    { kind: "video", available: false, operations: ["text-to-video", "image-to-video", "queue-status", "result-retrieval", "cancellation"],
      note: falConfigured ? "fal.ai credentials and model are configured; generation remains locked until approval and durable dispatch are enabled." :
        "fal.ai adapter is implemented; configure FAL_API_KEY as a Worker secret and FAL_VIDEO_MODEL as a Worker variable." },
    { kind: "audio", available: false, operations: ["voiceover", "music", "sound-effects", "caption-alignment"], note: "No authorized audio-generation provider has been connected." }
  ];
  return {
    service: "EPLER AI Media Studio",
    mode: falConfigured ? "provider-configured-awaiting-runtime" : "provider-adapter-ready",
    provider: "fal.ai",
    providerAdapterImplemented: true,
    providerCredentialsConfigured: falConfigured,
    canCreateCampaignBriefs: true, canCreateStoryboards: true, canExportProjectFiles: true,
    canSubmitGeneration: false, canRenderMedia: false, capabilities,
    requiredNextSteps: [
      "Set FAL_API_KEY using Cloudflare Worker secrets; never put it in browser code.",
      "Set FAL_VIDEO_MODEL to a fal.ai model ID whose input schema has been reviewed.",
      "Provision D1 and a Queue/Workflow consumer with atomic job claiming.",
      "Implement authenticated owner-scoped campaign approval, cost estimates, quotas, and private R2 artifact storage.",
      "Enable dispatch only after the exact campaign, selected model, target accounts, and maximum spend have user approval."
    ]
  };
}
