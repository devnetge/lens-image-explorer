import { getInjectable2 } from "@k8slens/injectable";
import { coreV1, kubeResourcesInjectionToken, nodeKind } from "@k8slens/kubernetes-contracts";
import type { Subscribable } from "@k8slens/subscribable";
import { computed, onBecomeObserved, onBecomeUnobserved } from "mobx";
import { createResourceState } from "./resource-state";
import { describeNodeRuntimeFromNode, type RuntimeNodeLike } from "./node-runtime";
import { createImageSizeLookup, type ImageSize } from "./image-sizes";
import type { ContainerImage } from "./image-model";

export interface NodeRuntimeSnapshot {
  readonly nodes: readonly RuntimeNodeLike[];
  readonly nodesByName: ReadonlyMap<string, RuntimeNodeLike>;
  readonly reason: string;
}

/** Own a Node subscription only while a runtime view observes the computed snapshot. */
export function createNodeRuntimeState(nodesForCluster?: () => Subscribable<readonly RuntimeNodeLike[]>) {
  const resource = createResourceState(nodesForCluster);
  const snapshot = computed<NodeRuntimeSnapshot>(() => {
    const nodes = resource.data.get();
    if (resource.error.get()) return { nodes: [], nodesByName: new Map(), reason: "Node data could not be read." };
    try {
      const list = nodes?.get() ?? [];
      const nodesByName = new Map<string, RuntimeNodeLike>();
      for (const node of list) {
        const name = node.metadata?.name;
        if (name && !nodesByName.has(name)) nodesByName.set(name, node);
      }
      return {
        nodes: list,
        nodesByName,
        reason: nodes ? "" : nodesForCluster ? "Node data has not loaded yet." : "Node data is unavailable.",
      };
    } catch {
      return { nodes: [], nodesByName: new Map(), reason: "Node data could not be read." };
    }
  });
  onBecomeObserved(snapshot, resource.start);
  onBecomeUnobserved(snapshot, resource.stop);
  return snapshot;
}

export const nodeRuntimeStateInjectable = getInjectable2({
  id: "lens-image-explorer-node-runtime-state",
  consumptions: [kubeResourcesInjectionToken],
  instantiate: (di) => {
    const resources = di.inject(kubeResourcesInjectionToken)();
    return (clusterId: string) => createNodeRuntimeState(() => resources(nodeKind, coreV1, clusterId));
  },
});

export const nodeRuntimeDetailsInjectable = getInjectable2({
  id: "lens-image-explorer-node-runtime-details",
  // Bound derived entries only; the shared per-cluster subscription owner stays stable.
  maxCacheSize: 1024,
  instantiate: (di) => {
    const stateForCluster = di.inject(nodeRuntimeStateInjectable);
    return (clusterId: string, nodeName: string) => {
      const state = stateForCluster(clusterId);
      return computed(() => {
        if (!nodeName) return describeNodeRuntimeFromNode("", undefined);
        const snapshot = state.get();
        return describeNodeRuntimeFromNode(nodeName, snapshot.nodesByName.get(nodeName), snapshot.reason);
      });
    };
  },
});

const emptySize: ImageSize = { label: "Unavailable", matchedContainers: 0, totalContainers: 0 };

/** Reuse the cluster's Node runtime subscription to match one container's node-reported image size. */
export const containerImageSizeInjectable = getInjectable2({
  id: "lens-image-explorer-container-image-size",
  maxCacheSize: 1024,
  instantiate: (di) => {
    const stateForCluster = di.inject(nodeRuntimeStateInjectable);
    const lookupByCluster = new Map<string, ReturnType<typeof computed<ReturnType<typeof createImageSizeLookup>>>>();
    return (clusterId: string, nodeName: string, imageID: string) => {
      if (!nodeName || !imageID) return computed(() => emptySize);
      let lookup = lookupByCluster.get(clusterId);
      if (!lookup) {
        const state = stateForCluster(clusterId);
        lookup = computed(() => createImageSizeLookup(state.get().nodes));
        lookupByCluster.set(clusterId, lookup);
      }
      const container = { nodeName, imageID } as ContainerImage;
      return computed(() => lookup.get()([container]));
    };
  },
});
