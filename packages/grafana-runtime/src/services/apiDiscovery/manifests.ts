import { isObject } from '@grafana/data';

import { getCachedPromise, invalidateCachedPromise } from '../../utils/getCachedPromise';
import { getAppPluginMetas } from '../pluginMeta/apps';
import { isSignedInOrAnonymous, NoUserSessionError } from '../user';

import { getWithTimeout, logRequestFailure } from './request';
import { type AppManifest, type AppManifestList } from './types';

const MANIFESTS_URL = '/apis/discovery/v1alpha2/manifests';
const MANIFESTS_CACHE_KEY = 'grafana-runtime:api-discovery:manifests';
const PLUGIN_GROUP_SUFFIX = '.ext.grafana.app';

export async function getAppManifests(): Promise<AppManifest[]> {
  const [manifests, apps] = await Promise.all([
    getCachedPromise(fetchAppManifests, { cacheKey: MANIFESTS_CACHE_KEY, defaultValue: [] }),
    getAppPluginMetas().catch(() => []),
  ]);
  const installed = new Set(apps.map((app) => app.id));
  return structuredClone(manifests.filter((manifest) => isInstalled(manifest, installed)));
}

export function invalidateAppManifests(): void {
  invalidateCachedPromise(MANIFESTS_CACHE_KEY);
}

// Temporary: the manifests API does not filter by namespace yet. Remove this once it does.
function isInstalled({ spec }: AppManifest, installedPluginIds: Set<string>): boolean {
  if (spec.group.endsWith(PLUGIN_GROUP_SUFFIX)) {
    const prefix = spec.group.slice(0, -PLUGIN_GROUP_SUFFIX.length);
    return installedPluginIds.has(prefix) || installedPluginIds.has(spec.appName);
  }
  if (!spec.group.includes('.')) {
    return installedPluginIds.has(spec.group);
  }
  return true;
}

async function fetchAppManifests(): Promise<AppManifest[]> {
  if (!isSignedInOrAnonymous()) {
    throw new NoUserSessionError();
  }

  try {
    const response = await getWithTimeout(MANIFESTS_URL);
    if (!isAppManifestList(response)) {
      throw new Error('API discovery: the response is not an AppManifestList');
    }
    return response.items;
  } catch (error) {
    throw logRequestFailure(MANIFESTS_URL, error);
  }
}

function isAppManifestList(value: unknown): value is AppManifestList {
  return isObject(value) && 'items' in value && Array.isArray(value.items);
}
