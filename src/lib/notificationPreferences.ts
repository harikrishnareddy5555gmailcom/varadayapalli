export type NotificationCategory =
  | 'feed'
  | 'status'
  | 'comments'
  | 'polls'
  | 'complaints'
  | 'events'
  | 'projects'
  | 'app_updates'
  | 'registrations'
  | 'emergency'
  | 'general';

export type CategoryPreference = {
  inApp: boolean;
  push: boolean;
};

export type CategoryPreferences = Partial<Record<NotificationCategory, Partial<CategoryPreference>>>;

export type NotificationLike = {
  type?: string | null;
  action_url?: string | null;
  title?: string | null;
  message?: string | null;
};

export const notificationCategories: Array<{
  key: NotificationCategory;
  label: string;
  description: string;
}> = [
  { key: 'feed', label: 'Feed posts', description: 'New posts and announcements in the feed.' },
  { key: 'status', label: 'Village status', description: 'Short status updates from villagers.' },
  { key: 'comments', label: 'Comments', description: 'Replies and discussion activity.' },
  { key: 'polls', label: 'Polls', description: 'New polls and voting reminders.' },
  { key: 'complaints', label: 'Complaints', description: 'Complaint reports and status changes.' },
  { key: 'events', label: 'Events', description: 'Event announcements and changes.' },
  { key: 'projects', label: 'Projects', description: 'Development project updates.' },
  { key: 'app_updates', label: 'App updates', description: 'New APK releases and app notices.' },
  { key: 'registrations', label: 'Registrations', description: 'New member approval alerts.' },
  { key: 'emergency', label: 'Emergency', description: 'Urgent safety and village alerts.' },
  { key: 'general', label: 'General', description: 'Other village notifications.' },
];

export const simpleNotificationGroups: Array<{
  key: string;
  label: string;
  description: string;
  categories: NotificationCategory[];
}> = [
  {
    key: 'village_updates',
    label: 'Posts & status',
    description: 'New feed posts, announcements, and village status updates.',
    categories: ['feed', 'status'],
  },
  {
    key: 'public_services',
    label: 'Complaints & polls',
    description: 'Complaint updates, polls, events, and village project updates.',
    categories: ['complaints', 'polls', 'events', 'projects'],
  },
  {
    key: 'account_app',
    label: 'App updates & replies',
    description: 'App update notices, replies, and other useful alerts.',
    categories: ['app_updates', 'comments', 'general'],
  },
];

export const defaultCategoryPreferences = (): Record<NotificationCategory, CategoryPreference> =>
  notificationCategories.reduce((acc, category) => {
    acc[category.key] = { inApp: true, push: true };
    return acc;
  }, {} as Record<NotificationCategory, CategoryPreference>);

export function mergeCategoryPreferences(preferences?: CategoryPreferences | null) {
  const merged = defaultCategoryPreferences();
  Object.entries(preferences ?? {}).forEach(([key, value]) => {
    if (!isNotificationCategory(key)) return;
    merged[key] = {
      inApp: value?.inApp ?? merged[key].inApp,
      push: value?.push ?? merged[key].push,
    };
  });
  return merged;
}

export function classifyNotification(notification: NotificationLike): NotificationCategory {
  const actionUrl = notification.action_url ?? '';
  const type = notification.type ?? '';
  const text = `${notification.title ?? ''} ${notification.message ?? ''}`.toLowerCase();

  if (type === 'emergency') return 'emergency';
  if (type === 'comment') return 'comments';
  if (type === 'complaint_update' || actionUrl.includes('/complaints')) return 'complaints';
  if (type === 'project_update' || actionUrl.includes('/projects')) return 'projects';
  if (type === 'event' || actionUrl.includes('/events')) return 'events';
  if (type === 'new_registration' || text.includes('registration')) return 'registrations';
  if (actionUrl.includes('/polls')) return 'polls';
  if (actionUrl.includes('status=')) return 'status';
  if (/^https?:\/\//i.test(actionUrl) || actionUrl.endsWith('.apk') || actionUrl.includes('/app-releases/')) return 'app_updates';
  if (type === 'announcement' || actionUrl.includes('/feed')) return 'feed';
  return 'general';
}

export function isNotificationAllowed(
  notification: NotificationLike,
  villagePreferences?: CategoryPreferences | null,
  userPreferences?: CategoryPreferences | null,
  channel: keyof CategoryPreference = 'inApp',
) {
  const category = classifyNotification(notification);
  const village = mergeCategoryPreferences(villagePreferences);
  if (village[category]?.[channel] === false) return false;

  const user = mergeCategoryPreferences(userPreferences);
  return user[category]?.[channel] !== false;
}

function isNotificationCategory(value: string): value is NotificationCategory {
  return notificationCategories.some((category) => category.key === value);
}

const isBrowser = typeof window !== 'undefined';
const missingTablesCache: Record<string, boolean> = {
  user_notification_preferences: isBrowser ? localStorage.getItem('use_db_notification_tables') !== 'true' : true,
  village_notification_settings: isBrowser ? localStorage.getItem('use_db_notification_tables') !== 'true' : true,
  event_notification_mutes: isBrowser ? localStorage.getItem('use_db_notification_tables') !== 'true' : true,
};


export function isTableMarkedAsMissing(tableName: string): boolean {
  if (missingTablesCache[tableName] !== undefined) return missingTablesCache[tableName];
  if (isBrowser) {
    try {
      if (localStorage.getItem(`missing_table_${tableName}`) === 'true') {
        missingTablesCache[tableName] = true;
        return true;
      }
    } catch (_) {}
  }
  return false;
}

export function markTableAsMissing(tableName: string): void {
  missingTablesCache[tableName] = true;
  if (isBrowser) {
    try {
      localStorage.setItem(`missing_table_${tableName}`, 'true');
    } catch (_) {}
  }
}

