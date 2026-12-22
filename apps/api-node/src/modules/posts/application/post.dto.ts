export interface TransitLocationInput {
  areaId?: string | null | undefined;
  buildingId?: string | null | undefined;
  roomText?: string | null | undefined;
  customLocation?: string | null | undefined;
  timeEstimateText?: string | null | undefined;
}

export type CreatePostInput = {
  type: "LOST" | "FOUND";
  description: string;
  contactInfo: string;
  title: string;
  categoryId: string;
  lostFoundAt: Date;
  lostFoundEndAt?: Date | null | undefined;
  illustrationId?: string;
  illustrationDraftId?: string;
  areaId?: string | null | undefined;
  buildingId?: string | null | undefined;
  analysisSignals?: {
    visualAttributes: string[];
    visibleText: string[];
    confidence: number;
    imageEmbedding?: number[] | null | undefined;
  } | undefined;
  imageEmbedding?: number[] | null | undefined;
  roomText?: string | null | undefined;
  customLocation?: string | null | undefined;
  handoverPointId?: string | null | undefined;
  visibilityMode?: "PUBLIC" | "PRIVATE_DETAILS" | undefined;
  transitLocations?: TransitLocationInput[] | undefined;
};

export type UpdatePostInput = {
  status?: "OPEN" | "CLOSED" | "RESOLVED" | undefined;
  description?: string | undefined;
  areaId?: string | null | undefined;
  buildingId?: string | null | undefined;
  contactInfo?: string | undefined;
  title?: string | undefined;
  categoryId?: string | undefined;
  roomText?: string | null | undefined;
  customLocation?: string | null | undefined;
  lostFoundAt?: Date | undefined;
  lostFoundEndAt?: Date | null | undefined;
  handoverPointId?: string | null | undefined;
  visibilityMode?: "PUBLIC" | "PRIVATE_DETAILS" | undefined;
  transitLocations?: TransitLocationInput[] | undefined;
};

export type ListPostsQuery = { sort: "newest" | "oldest" | "incident_newest" | "incident_oldest"; page: number; pageSize: number; type?: "LOST" | "FOUND" | undefined; status?: "OPEN" | "RESOLVED" | "MATCHED" | "CLOSED" | "EXPIRED" | "HIDDEN" | undefined; areaId?: string | undefined; buildingId?: string | undefined; q?: string | undefined; categoryId?: string | undefined; };

export type ListOwnPostsQuery = { sort: "newest" | "oldest" | "incident_newest" | "incident_oldest"; page: number; pageSize: number; type?: "LOST" | "FOUND" | undefined; status?: "OPEN" | "CLOSED" | "RESOLVED" | "MATCHED" | "EXPIRED" | undefined; areaId?: string | undefined; buildingId?: string | undefined; q?: string | undefined; categoryId?: string | undefined; };

export type UploadMediaInput = { mediaKind: "ITEM" | "EVIDENCE"; sortOrder?: number | undefined; };

export type AnalyzePostImageInput = { type: "LOST" | "FOUND"; };
