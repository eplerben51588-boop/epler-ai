/**
 * EPLER AI media-generation provider boundary.
 *
 * No external provider is configured in this release. This module deliberately
 * reports unavailable capabilities rather than pretending to render media.
 * Provider-specific adapters can implement this contract without exposing
 * credentials to browser code.
 */
export type MediaKind = "image" | "video" | "audio";

export interface MediaCapability {
  kind: MediaKind;
  available: boolean;
  operations: string[];
  note: string;
}

export interface MediaProvider {
  readonly id: string;
  getCapabilities(): MediaCapability[];
}

export class UnconfiguredMediaProvider implements MediaProvider {
  readonly id = "unconfigured";

  getCapabilities(): MediaCapability[] {
    return [
      {
        kind: "image",
        available: false,
        operations: ["product-scene-generation", "image-editing"],
        note: "No image-generation provider has been connected."
      },
      {
        kind: "video",
        available: false,
        operations: ["text-to-video", "image-to-video", "video-editing", "render-export"],
        note: "Video generation and rendering are not enabled yet."
      },
      {
        kind: "audio",
        available: false,
        operations: ["voiceover", "music", "sound-effects", "caption-alignment"],
        note: "No authorized audio-generation provider has been connected."
      }
    ];
  }
}

export function getMediaReadiness() {
  const provider = new UnconfiguredMediaProvider();
  return {
    service: "EPLER AI Media Studio",
    mode: "planning-only",
    provider: provider.id,
    canCreateCampaignBriefs: true,
    canCreateStoryboards: true,
    canExportProjectFiles: true,
    canRenderMedia: false,
    capabilities: provider.getCapabilities(),
    requiredNextSteps: [
      "Select an image/video/audio provider based on supported formats, regional availability, privacy, and cost.",
      "Implement a server-side provider adapter and store its credentials as Cloudflare secrets.",
      "Add user authentication, per-user quotas, and explicit consent before uploading private assets.",
      "Add durable job storage and object storage before accepting long-running renders."
    ]
  };
}
