/**
 * An `/apis` group the server serves, as returned by {@link getAPIGroup}.
 *
 * A simplified version of the Kubernetes `APIGroup` response, not the response itself, so the public
 * API and the plugin-compat wrappers don't depend on the Kubernetes format. `preferredVersion` is
 * always set, and versions are plain strings.
 *
 * @alpha
 */
export interface APIGroupInfo {
  /** The group name, such as `dashboard.grafana.app`. */
  readonly group: string;
  /** In the order the server lists them, which is its order of preference. */
  readonly versions: readonly string[];
  /** The version the server prefers. One of `versions`. */
  readonly preferredVersion: string;
}

interface GroupVersionForDiscovery {
  version: string;
}

/** The Kubernetes `APIGroup`, served by `GET /apis/<group>/`. Only the fields discovery reads. */
export interface K8sAPIGroup {
  name: string;
  /** `null` when empty, because Go writes an empty list that way. */
  versions: GroupVersionForDiscovery[] | null;
  preferredVersion?: GroupVersionForDiscovery;
}

/** The Kubernetes `APIGroupList`, served by `GET /apis`. */
export interface K8sAPIGroupList {
  groups: K8sAPIGroup[];
}

export interface AppManifestKind {
  kind: string;
  plural?: string;
  resource?: string;
  scope: string;
  userReadable?: boolean;
  folderScoped?: boolean;
  admission?: {
    validation?: { operations: string[] };
    mutation?: { operations: string[] };
  };
  conversion?: boolean;
  secure?: unknown[];
  selectableFields?: string[];
  search?: { endpoint?: boolean; trash?: boolean; hybrid?: boolean; global?: boolean };
  embed?: unknown;
  routes?: Record<string, unknown>;
  extensions?: {
    provisioning?: { enabled?: boolean };
    ui?: AppManifestKindUI;
  };
}

export interface AppManifestKindUI {
  icon?: string;
  route?: string;
  createRoute?: string;
  label?: string;
  labelPlural?: string;
}

export interface AppManifestVersion {
  name: string;
  served?: boolean;
  kinds?: AppManifestKind[];
  routes?: { namespaced?: Record<string, unknown>; cluster?: Record<string, unknown> };
  openapi?: { paths?: Record<string, unknown> };
}

export interface AppManifestSpec {
  appName: string;
  appDisplayName: string;
  group: string;
  versions: AppManifestVersion[];
  preferredVersion?: string;
  roles?: Record<string, { title: string; description: string }>;
}

export interface AppManifest {
  metadata: { name: string };
  spec: AppManifestSpec;
}

export interface AppManifestList {
  items: AppManifest[];
}
