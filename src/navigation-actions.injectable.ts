import { getInjectable2 } from "@k8slens/injectable";
import { navigateToInjectionToken } from "@k8slens/navigation-contracts";
import { imagesStateInjectable } from "./images-state.injectable";
import { logsStateInjectable } from "./logs-state.injectable";
import { imagesNavigationKind, logsNavigationKind } from "./navigation-targets";

export interface OpenLogsScope {
  readonly namespace?: string;
  readonly workload?: string;
  readonly pod?: string;
}

export const openImageLogsInjectable = getInjectable2({
  id: "lens-image-explorer-open-image-logs",
  consumptions: [navigateToInjectionToken.for(logsNavigationKind)],
  instantiate: (di) => {
    const navigate = di.inject(navigateToInjectionToken.for(logsNavigationKind))();
    const stateFor = di.inject(logsStateInjectable);
    return (clusterId: string) => async (image: string, scope: OpenLogsScope = {}) => {
      const logs = stateFor(clusterId);
      logs.setScope("namespace", scope.namespace ?? "");
      if (scope.workload) logs.setScope("workload", scope.workload);
      if (image) logs.setScope("image", image);
      if (scope.pod) logs.setFilter("pod", scope.pod);
      await navigate({ clusterId });
    };
  },
});

export const openImageInExplorerInjectable = getInjectable2({
  id: "lens-image-explorer-open-image-view",
  consumptions: [navigateToInjectionToken.for(imagesNavigationKind)],
  instantiate: (di) => {
    const navigate = di.inject(navigateToInjectionToken.for(imagesNavigationKind))();
    const stateFor = di.inject(imagesStateInjectable);
    return (clusterId: string) => async (image: string, namespace?: string) => {
      stateFor(clusterId).focusImage(image, namespace);
      await navigate({ clusterId });
    };
  },
});
