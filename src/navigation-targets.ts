import { getNavigationTargetKind } from "@k8slens/navigation-contracts";

/** Shared navigation target kinds keep view-to-view actions free of circular imports. */
export const imagesNavigationKind = getNavigationTargetKind<{ clusterId: string }>()("lens-image-explorer-images");
export const logsNavigationKind = getNavigationTargetKind<{ clusterId: string }>()("lens-image-explorer-logs");
