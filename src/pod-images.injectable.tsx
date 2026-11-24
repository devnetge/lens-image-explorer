import { buildDetailsPanelSectionBunch, type DetailsPanelSectionProps } from "@k8slens/details-panel-contracts";
import { DrawerItem, DrawerSubTitle, NoItemsDetailItem } from "@k8slens/details-panel-components";
import { coreV1, podKind } from "@k8slens/kubernetes-contracts";
import { Div, Code, Span } from "@k8slens/element-components";
import { ContentCopyIcon } from "@k8slens/icon";
import { PlainButton } from "@k8slens/input-components";
import { useSyncInject } from "@k8slens/use-inject";
import { observer } from "mobx-react";
import { describePodImagesInjectable, imageActionsInjectable } from "./images-state.injectable";
import { openImageInExplorerInjectable, openImageLogsInjectable } from "./navigation-actions.injectable";
import { RegistryBadges } from "./registry-badges";
import { registryDetailsInjectable } from "./registry-details.injectable";
import { containerImageSizeInjectable } from "./node-runtime.injectable";
import { NodeRuntime } from "./node-runtime-view";

const PodRegistryBadges = ({ image }: { image: string }) => (
  <RegistryBadges details={useSyncInject(registryDetailsInjectable, image)} />
);

const PodContainerSize = observer(({ clusterId, nodeName, imageID }: { clusterId: string; nodeName: string; imageID: string }) => {
  const size = useSyncInject(containerImageSizeInjectable, clusterId, nodeName, imageID).get();
  if (size.maxBytes === undefined) return null;
  return <DrawerItem name="Reported size" $className="lie-pod-image-row">
    <Span>{size.label}</Span>
  </DrawerItem>;
});

export const PodRuntimeImageID = ({ value, copy }: { value: string; copy: (value: string) => Promise<void> }) => (
  <Div $className="lie-pod-runtime-id">
    <Code aria-label="Full runtime image ID" $padding="s" $backgroundColor="backgroundSecondary"
      $color={value ? "textDefault" : "textMuted"} $className="lie-pod-runtime-value lie-mono">
      {value || "Not reported yet"}
    </Code>
    <PlainButton Icon={ContentCopyIcon} $disabled={!value} $onClick={() => copy(value)}
      aria-label="Copy full runtime image ID" $tooltip="Copy the complete runtime image ID"
      $padding="xs" $font={{ size: "s" }} $className="lie-pod-copy-id">Copy</PlainButton>
  </Div>
);

export const PodImages = observer(({ resource, clusterId }: DetailsPanelSectionProps<typeof podKind, typeof coreV1>) => {
  const describe = useSyncInject(describePodImagesInjectable);
  const actions = useSyncInject(imageActionsInjectable, clusterId);
  const openLogs = useSyncInject(openImageLogsInjectable, clusterId);
  const openImage = useSyncInject(openImageInExplorerInjectable, clusterId);
  const containers = describe(resource);
  const pullSecrets = containers[0]?.imagePullSecrets ?? [];
  return <Div $className="lie-pod-images">
    {containers.length ? containers.map((container) => {
      const statusDetail = [
        container.stateReason,
        container.lastTerminatedReason ? `last: ${container.lastTerminatedReason}` : "",
        container.restartCount > 0 ? `${container.restartCount} restart${container.restartCount === 1 ? "" : "s"}` : "",
      ].filter(Boolean).join(" · ");
      return <Div key={container.id} $className="lie-pod-container">
        <DrawerSubTitle $className="lie-pod-container-title">
          <Span $font={{ bold: true }}>{container.containerName}</Span>
          <Span $color="textMuted" $font={{ size: "s", bold: false }}>{container.kind} · {container.state}</Span>
        </DrawerSubTitle>
        <DrawerItem name="Requested image" $className="lie-pod-image-row">
          <Code $padding="s" $backgroundColor="backgroundSecondary" $className="lie-pod-requested-image lie-mono">
            {container.requestedImage}
          </Code>
        </DrawerItem>
        <DrawerItem name="Registry" $className="lie-pod-image-row">
          <Div $className="lie-pod-image-value"><PodRegistryBadges image={container.requestedImage} /></Div>
        </DrawerItem>
        <DrawerItem name="Runtime image ID" $className="lie-pod-image-row">
          <PodRuntimeImageID value={container.imageID} copy={actions.copyID} />
        </DrawerItem>
        <DrawerItem name="Node runtime" $className="lie-pod-image-row">
          <NodeRuntime clusterId={clusterId} nodeName={container.nodeName} />
        </DrawerItem>
        {container.nodeName && container.imageID && <PodContainerSize clusterId={clusterId} nodeName={container.nodeName} imageID={container.imageID} />}
        {container.imagePullPolicy && <DrawerItem name="Pull policy" $className="lie-pod-image-row">
          <Span>{container.imagePullPolicy}</Span>
        </DrawerItem>}
        {statusDetail && <DrawerItem name="Status detail" $className="lie-pod-image-row">
          <Span>{statusDetail}</Span>
        </DrawerItem>}
        <Div $className="lie-pod-actions">
          <PlainButton $padding="xs" $font={{ size: "s" }} $disabled={!container.requestedImage}
            $tooltip="Inspect this image in Image Explorer"
            $onClick={() => void openImage(container.requestedImage, container.namespace).catch(() => undefined)}>
            Image Explorer
          </PlainButton>
          <PlainButton $padding="xs" $font={{ size: "s" }}
            $tooltip="Open Logs Explorer scoped to this Pod and image"
            $onClick={() => void openLogs(container.requestedImage, { namespace: container.namespace, pod: container.podName }).catch(() => undefined)}>
            Logs
          </PlainButton>
        </Div>
      </Div>;
    }) : <NoItemsDetailItem>No container images reported.</NoItemsDetailItem>}
    {pullSecrets.length > 0 && <DrawerItem name="Image pull secrets" $className="lie-pod-image-row">
      <Code $padding="s" $backgroundColor="backgroundSecondary" $className="lie-pod-requested-image lie-mono">
        {pullSecrets.join(", ")}
      </Code>
    </DrawerItem>}
    {actions.feedback.get() && <DrawerItem name="Clipboard" $className="lie-pod-image-row">
      <Span role="status">{actions.feedback.get()}</Span>
    </DrawerItem>}
  </Div>;
});

export const podImagesSection = buildDetailsPanelSectionBunch({
  id: "image-explorer-container-images", kind: podKind, apiVersion: coreV1,
  title: "Container images", orderNumber: 35, Component: PodImages,
});
