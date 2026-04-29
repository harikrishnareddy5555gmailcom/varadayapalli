const VILLAGE_STATUS_SCHEMA_UNAVAILABLE_EVENT = 'village-status-schema-unavailable';
const VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT = 'village-status-schema-available';
const VILLAGE_STATUS_SCHEMA_REQUESTED_STORAGE_KEY = 'vc-village-status-requested';

let villageStatusSchemaUnavailable = false;
let villageStatusSchemaRequested =
  typeof window === 'undefined'
    ? true
    : window.localStorage.getItem(VILLAGE_STATUS_SCHEMA_REQUESTED_STORAGE_KEY) !== '0';

type MaybeSupabaseError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
};

const STATUS_SCHEMA_ERROR_CODES = new Set([
  '42P01',
  'PGRST200',
  'PGRST201',
  'PGRST205',
]);

export function isVillageStatusSchemaMissing(error: unknown) {
  const candidate = (error ?? {}) as MaybeSupabaseError;
  const message = `${candidate.message ?? ''} ${candidate.details ?? ''} ${candidate.hint ?? ''}`.toLowerCase();

  return (
    candidate.status === 404 ||
    candidate.status === 403 ||
    candidate.status === 500 ||
    STATUS_SCHEMA_ERROR_CODES.has(candidate.code ?? '') ||
    message.includes('village_statuses') ||
    message.includes('village_status_views') ||
    message.includes('village_status_reactions') ||
    message.includes('village_status_hidden_users') ||
    message.includes('could not find the table') ||
    message.includes('relationship') ||
    message.includes('foreign key') ||
    message.includes('infinite recursion') ||
    message.includes('stack depth') ||
    message.includes('policy') ||
    message.includes('permission denied')
  );
}

export function hasVillageStatusFeature() {
  return villageStatusSchemaRequested && !villageStatusSchemaUnavailable;
}

export function disableVillageStatusFeature() {
  if (villageStatusSchemaUnavailable) return;
  villageStatusSchemaUnavailable = true;
  window.dispatchEvent(new CustomEvent(VILLAGE_STATUS_SCHEMA_UNAVAILABLE_EVENT));
}

export function subscribeVillageStatusFeatureUnavailable(callback: () => void) {
  const handler = () => callback();
  window.addEventListener(VILLAGE_STATUS_SCHEMA_UNAVAILABLE_EVENT, handler);
  return () => window.removeEventListener(VILLAGE_STATUS_SCHEMA_UNAVAILABLE_EVENT, handler);
}

export function enableVillageStatusFeature() {
  villageStatusSchemaRequested = true;
  window.localStorage.setItem(VILLAGE_STATUS_SCHEMA_REQUESTED_STORAGE_KEY, '1');
  if (!villageStatusSchemaUnavailable) return;
  villageStatusSchemaUnavailable = false;
  window.dispatchEvent(new CustomEvent(VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT));
}

export function subscribeVillageStatusFeatureAvailable(callback: () => void) {
  const handler = () => callback();
  window.addEventListener(VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT, handler);
  return () => window.removeEventListener(VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT, handler);
}

export function requestVillageStatusFeature() {
  if (villageStatusSchemaRequested) return;
  villageStatusSchemaRequested = true;
  window.localStorage.setItem(VILLAGE_STATUS_SCHEMA_REQUESTED_STORAGE_KEY, '1');
  window.dispatchEvent(new CustomEvent(VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT));
}

export function clearVillageStatusFeatureRequest() {
  villageStatusSchemaRequested = false;
  villageStatusSchemaUnavailable = false;
  window.localStorage.setItem(VILLAGE_STATUS_SCHEMA_REQUESTED_STORAGE_KEY, '0');
  window.dispatchEvent(new CustomEvent(VILLAGE_STATUS_SCHEMA_AVAILABLE_EVENT));
}
