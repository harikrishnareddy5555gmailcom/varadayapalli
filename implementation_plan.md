# Implementation Plan — Push Notifications Engine (Phase 2.8)

This document presents the complete architectural specification and implementation plan for the **Push Notifications Engine** in **Project Nexus**. 

---

## 1. Phase Overview

### Purpose
The Push Notifications Engine delivers real-time, asynchronous, out-of-band alerts to mobile (iOS, Android), web, and desktop clients. It bridges Project Nexus domain events with external push delivery networks (Firebase Cloud Messaging - FCM) while respecting user notification preferences, space isolation, channel permissions, and device states.

### Goals
- **Decoupled Architecture**: Process push notifications asynchronously via Domain Event listeners without delaying core HTTP/WebSocket message ingestion.
- **Multicast Efficiency**: Support multi-device delivery per user with batch FCM sending (`sendEachForMulticast`).
- **Granular Control**: Implement hierarchical notification preference inheritance (Global → Space → Channel) with mention overrides.
- **Resilient Token Management**: Provide self-healing FCM token registration, refresh, and invalid/expired token pruning.
- **Flutter Tap-Routing Ready**: Format standardized FCM payloads containing deep-linking parameters (`spaceId`, `channelId`, `messageId`, `type`).

### Scope
- Database schema extensions for device tokens, user notification preferences, space-level preferences, and channel-level preferences.
- Integration of Firebase Admin SDK (`firebase-admin`) into the NestJS backend.
- Event-driven listeners consuming domain events (`MessageCreated`, `MentionCreated`, `ChannelInvite`, `SpaceInvite`, `SystemAlert`).
- Multi-layer preference evaluation engine (Global, Space, Channel, Mute, Mention Override).
- Device registration, token refresh, and lifecycle REST APIs.
- User preference management REST APIs.
- FCM payload builder supporting Android, iOS (APNs), and Web display/data configurations.
- Invalid token auto-cleanup mechanism.

### Dependencies
- **Phase 1.1 - Foundation**: User authentication, JWT tokens, and device tracking.
- **Phase 2.1 & 2.2 - Spaces & Channels**: Multi-tenant space isolation, channel memberships, and RBAC bitmask permissions.
- **Phase 2.3 & 2.4 - Messages & Realtime**: Message creation domain events and NestJS EventEmitter integration.
- **Phase 2.6 - Reactions & Mentions**: Mention parsing and `MentionCreated` domain events.
- **Infrastructure**: Redis 7 cache, PostgreSQL 16 database, Docker Compose environment.

### Out of Scope
- Direct APNs HTTP/2 or WebPush direct protocols (FCM handles cross-platform abstraction).
- SMS or Email fallback delivery channels (deferred to Phase 3.x).
- In-app notification UI components for Flutter (handled in mobile client implementation phase).
- Dynamic AI notification summary generation.

---

## 2. Notification Architecture

### Complete End-to-End Delivery Flow

```
[ Client A (Sender) ]
       │  HTTP / Socket
       ▼
[ Message Controller / Service ]
       │
       ├─► 1. Save Message to PostgreSQL (DB Transaction)
       ├─► 2. Emit Realtime Socket Event (Connected Clients)
       │
       ▼
[ Domain Event Bus ] ──► (MessageCreatedEvent / MentionCreatedEvent)
       │
       ▼ (Async Decoupled Execution)
[ PushNotificationEventListener ]
       │
       ▼
[ RecipientResolverService ]
       ├─► Fetch Channel Members (Exclude Sender & Soft-deleted users)
       └─► Filter Members with VIEW_CHANNEL Permissions
       │
       ▼
[ PreferenceEvaluatorService ]
       ├─► Evaluate Global User Preferences
       ├─► Evaluate Space-level Mute / Settings
       ├─► Evaluate Channel-level Mute / Settings
       └─► Apply Mention Override Rule (Mentions bypass Mute if enabled)
       │
       ▼
[ DeviceRepository / Token Cache ]
       └─► Fetch Active FCM Tokens for Filtered Recipients
       │
       ▼
[ FcmPayloadBuilderService ]
       └─► Build Unified FCM Multicast Payload (Data-only / Hybrid)
       │
       ▼
[ Firebase Cloud Messaging (FCM) ]
       │
       ├───────────────────────┬───────────────────────┐
       ▼                       ▼                       ▼
 [ Android Device ]       [ iOS Device ]        [ Web Client ]
       │                       │                       │
       └───────────────────────┴───────────────────────┘
                               │
                               ▼
                  [ Flutter Client Tap Routing ]
                               │
            Opens App ──► Navigates to Space/Channel/Message
```

### Layer Responsibilities

1. **Domain Event Bus (`EventEmitter2`)**: Decouples notification dispatch from HTTP request cycles. Emits strongly-typed events immediately after database transactions commit.
2. **PushNotificationEventListener**: Subscribes to domain events in the background. Orchestrates resolution, evaluation, and dispatch without blocking API response times.
3. **RecipientResolverService**: Identifies candidate user IDs for a given space/channel event, excluding the sender, blocked users, and members lacking read permissions.
4. **PreferenceEvaluatorService**: Executes hierarchical inheritance rules (Global → Space → Channel) to determine if a notification should be delivered to a specific recipient.
5. **DeviceRepository & Token Cache**: Maintains active FCM registration tokens per user device, backed by Redis caching for high-throughput lookups.
6. **FcmPayloadBuilderService**: Constructs target-platform specific FCM message payloads (Android notification channels, APNs badge/sound/category headers, deep-link data dictionaries).
7. **FcmProviderService (Firebase Admin SDK)**: Executes batch multicast delivery (`sendEachForMulticast`) to FCM endpoints and captures delivery response metrics.
8. **TokenCleanupService**: Intercepts FCM error codes (`messaging/registration-token-not-registered`, `messaging/invalid-registration-token`) and prunes stale tokens from `user_devices`.
9. **Flutter Client Tap Router**: Parses incoming FCM `data` payload on device, handles foreground/background display, and routes user tap actions to the designated Space/Channel view.

---

## 3. Notification Types

| Notification Type | MVP / Future | Trigger Event | Default Priority | Sound / Alert | Collapse Key |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **New Direct Message** | **MVP** | `MessageCreatedEvent` in DM channel | High | Default | `dm:<channelId>` |
| **New Group Message** | **MVP** | `MessageCreatedEvent` in Text channel | Normal / High | Default | `channel:<channelId>` |
| **User Mention** | **MVP** | `MentionCreatedEvent` | High | Urgent / Special | `mention:<messageId>` |
| **Message Reply** | Future | `MessageRepliedEvent` | Normal | Default | `thread:<parentMsgId>` |
| **Channel Invitation**| **MVP** | `ChannelInviteCreatedEvent` | High | System Default | `invite:channel:<id>` |
| **Space Invitation**  | **MVP** | `SpaceInviteCreatedEvent` | High | System Default | `invite:space:<id>` |
| **Admin Announcement**| **MVP** | `AdminAnnouncementEvent` | High | Persistent | `announcement:<id>` |
| **System Alert**      | **MVP** | `SystemAlertEvent` | High | System Alert | `system:<alertId>` |

---

## 4. User Preferences & Inheritance Engine

### Preference Hierarchy & Resolution Matrix

Notification delivery for a user $U$ in Space $S$ and Channel $C$ for Event $E$ is evaluated through a 4-tier waterfall algorithm:

```
                  ┌──────────────────────────────┐
                  │ Global Push Enabled (User)   │
                  └──────────────┬───────────────┘
                                 │ False ──► REJECT (Muted)
                                 ▼ True
                  ┌──────────────────────────────┐
                  │ Check Do Not Disturb (DND)   │
                  └──────────────┬───────────────┘
                                 │ Active ──► REJECT (Muted)
                                 ▼ Inactive
                  ┌──────────────────────────────┐
                  │ Space Preference (SpaceMember)│
                  └──────────────┬───────────────┘
                                 │ MUTED ──► Check Mention Override
                                 │ ALL / MENTIONS_ONLY
                                 ▼
                  ┌──────────────────────────────┐
                  │ Channel Preference (Member)   │
                  └──────────────┬───────────────┘
                                 │ INHERIT ──► Use Space Setting
                                 │ MUTED ────► Check Mention Override
                                 │ ALL / MENTIONS_ONLY
                                 ▼
                  ┌──────────────────────────────┐
                  │ Evaluation Decision Result   │
                  └──────────────────────────────┘
```

### Inheritance Rules

1. **Global User Preferences (`user_preferences`)**:
   - `pushEnabled` (boolean): Master toggle. If `false`, ALL push notifications are suppressed for this user across all spaces.
   - `soundEnabled` (boolean): Controls default sound setting in FCM payload.
   - `dndEnabled` (boolean) & DND Time Range (`dndStart`, `dndEnd`): If current UTC time falls within DND window, non-urgent notifications are suppressed.

2. **Space-Level Preferences (`space_notification_preferences`)**:
   - `mode`: `ALL_MESSAGES` | `MENTIONS_ONLY` | `MUTED`.
   - If set to `MUTED`, all channel notifications in this space are suppressed unless overridden by a mention rule.

3. **Channel-Level Preferences (`channel_notification_preferences`)**:
   - `mode`: `INHERIT` | `ALL_MESSAGES` | `MENTIONS_ONLY` | `MUTED`.
   - `INHERIT` defers evaluation to the parent Space preference.
   - Explicit channel settings override Space defaults.

4. **Mention Override Rule**:
   - If event type is `USER_MENTION` or `DIRECT_MESSAGE` and `allowMentionOverride = true` (default), the notification is delivered even if Space or Channel mode is set to `MUTED` or `MENTIONS_ONLY`.

---

## 5. Device Management & Token Lifecycle

### Device Tracking
Each user can register multiple active devices (iOS, Android, Web, Desktop). Devices are tracked in the `user_devices` table under a compound unique constraint `(userId, deviceId)`.

### Token Registration & Refresh Flow
1. **Registration**: When a user logs in or launches the Flutter client, the app fetches the current FCM token from Firebase SDK and posts to `POST /api/v1/devices`.
2. **Refresh**: When Firebase SDK rotates an FCM token on the device, the client calls `PUT /api/v1/devices/:deviceId/token`.
3. **Logout / Deactivation**: Upon logout, the client invokes `DELETE /api/v1/devices/:deviceId`, revoking the FCM token and removing device records.
4. **Stale Token Pruning**:
   - When FCM returns `messaging/registration-token-not-registered` or `messaging/invalid-registration-token` during multicast dispatch, the backend automatically nullifies or deletes the corresponding `user_devices` record.
   - A scheduled nightly cleanup job removes devices with `lastActiveAt` older than 90 days.

---

## 6. Database Design

### New & Extended Tables

```
┌────────────────────────────────────────────────────────────────────────┐
│                              users                                     │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ 1:N
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                           user_devices                                 │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
│  userId (FK -> users.id, CASCADE)                                      │
│  deviceId (VarChar 100)                                                │
│  fcmToken (Text, Nullable)                                             │
│  platform (VarChar 20: ios, android, web, desktop)                    │
│  deviceName (VarChar 100, Nullable)                                    │
│  clientVersion (VarChar 20, Nullable)                                  │
│  lastActiveAt (Timestamp)                                              │
│  createdAt (Timestamp)                                                 │
│  UINDEX(userId, deviceId)                                              │
│  INDEX(fcmToken)                                                       │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                        user_preferences                                │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
│  userId (FK -> users.id, UNIQUE, CASCADE)                              │
│  pushEnabled (Boolean, Default: true)                                  │
│  soundEnabled (Boolean, Default: true)                                 │
│  dndEnabled (Boolean, Default: false)                                  │
│  dndStart (VarChar 5, Nullable: "22:00")                               │
│  dndEnd (VarChar 5, Nullable: "07:00")                                 │
│  updatedAt (Timestamp)                                                 │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│               space_notification_preferences                           │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
│  spaceId (FK -> spaces.id, CASCADE)                                    │
│  userId (FK -> users.id, CASCADE)                                      │
│  mode (Enum: ALL_MESSAGES, MENTIONS_ONLY, MUTED)                       │
│  allowMentionOverride (Boolean, Default: true)                         │
│  createdAt, updatedAt                                                  │
│  UINDEX(spaceId, userId)                                               │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│              channel_notification_preferences                          │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
│  spaceId (FK -> spaces.id, CASCADE)                                    │
│  channelId (FK -> channels.id, CASCADE)                                │
│  userId (FK -> users.id, CASCADE)                                      │
│  mode (Enum: INHERIT, ALL_MESSAGES, MENTIONS_ONLY, MUTED)              │
│  createdAt, updatedAt                                                  │
│  UINDEX(channelId, userId)                                             │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                            notifications                               │
├────────────────────────────────────────────────────────────────────────┤
│  id (PK, UUID)                                                         │
│  spaceId (FK -> spaces.id, Nullable, CASCADE)                          │
│  recipientId (FK -> users.id, CASCADE)                                 │
│  actorId (FK -> users.id, Nullable, SET NULL)                          │
│  type (Enum: NotificationType)                                         │
│  title (VarChar 150)                                                   │
│  body (VarChar 500)                                                    │
│  payload (Json)                                                        │
│  isRead (Boolean, Default: false)                                      │
│  createdAt (Timestamp)                                                 │
│  INDEX(recipientId, isRead, createdAt DESC)                            │
└────────────────────────────────────────────────────────────────────────┘
```

### Retention & Purge Strategy
- **In-App `notifications` Table**: Partitioned or pruned via automated cron job retaining records for **30 days**. Notifications older than 30 days are automatically deleted to prevent unbounded table growth.
- **`user_devices` Table**: Devices inactive for >90 days without FCM token refresh are purged.

---

## 7. REST APIs Specification

### 1. Device Management

#### Register / Update Device
- **Endpoint**: `POST /api/v1/devices`
- **Guards**: `JwtAccessGuard`
- **Request Body**:
  ```json
  {
    "deviceId": "unique-hardware-or-installation-id",
    "fcmToken": "fcm_token_string_from_firebase",
    "platform": "android",
    "deviceName": "Pixel 8 Pro",
    "clientVersion": "1.4.0"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "id": "c7a8b9d0-1234-5678-9abc-def012345678",
    "deviceId": "unique-hardware-or-installation-id",
    "fcmToken": "fcm_token_string_from_firebase",
    "platform": "android",
    "lastActiveAt": "2026-07-30T10:00:00Z"
  }
  ```

#### Refresh FCM Token
- **Endpoint**: `PUT /api/v1/devices/:deviceId/token`
- **Guards**: `JwtAccessGuard`
- **Request Body**:
  ```json
  {
    "fcmToken": "new_refreshed_fcm_token"
  }
  ```
- **Response (200 OK)**: Updated device object.

#### Delete Device (Logout)
- **Endpoint**: `DELETE /api/v1/devices/:deviceId`
- **Guards**: `JwtAccessGuard`
- **Response (200 OK)**: `{ "success": true }`

---

### 2. Preference Management

#### Update Global Preferences
- **Endpoint**: `PATCH /api/v1/users/me/notification-preferences`
- **Guards**: `JwtAccessGuard`
- **Request Body**:
  ```json
  {
    "pushEnabled": true,
    "soundEnabled": true,
    "dndEnabled": true,
    "dndStart": "22:00",
    "dndEnd": "07:00"
  }
  ```

#### Update Space Notification Preferences
- **Endpoint**: `PATCH /api/v1/spaces/:spaceId/notification-preferences`
- **Guards**: `JwtAccessGuard`, `SpaceMemberGuard`
- **Request Body**:
  ```json
  {
    "mode": "MENTIONS_ONLY",
    "allowMentionOverride": true
  }
  ```

#### Update Channel Notification Preferences
- **Endpoint**: `PATCH /api/v1/spaces/:spaceId/channels/:channelId/notification-preferences`
- **Guards**: `JwtAccessGuard`, `SpaceMemberGuard`, `ChannelMemberGuard`
- **Request Body**:
  ```json
  {
    "mode": "MUTED"
  }
  ```

---

### 3. Notification History & Inbox

#### List User Notifications
- **Endpoint**: `GET /api/v1/notifications?page=1&limit=20&unreadOnly=false`
- **Guards**: `JwtAccessGuard`
- **Response (200 OK)**: Paginated array of notifications with `unreadCount`.

#### Mark Notification as Read
- **Endpoint**: `PATCH /api/v1/notifications/:id/read`
- **Guards**: `JwtAccessGuard`

#### Mark All as Read
- **Endpoint**: `PATCH /api/v1/notifications/read-all`
- **Guards**: `JwtAccessGuard`

---

## 8. Firebase Cloud Messaging (FCM) Integration

### Payload Architecture (Data-First Design)

To ensure consistent background processing, custom sound triggers, and rich Flutter notification presentation across Android and iOS, Project Nexus utilizes **Data-Dominant Payload Formatting**:

```json
{
  "tokens": [
    "fcm_token_1",
    "fcm_token_2"
  ],
  "notification": {
    "title": "Alex Rivers in #general",
    "body": "Hey team, the Phase 2.8 deployment is ready!"
  },
  "data": {
    "nexusType": "NEW_MESSAGE",
    "spaceId": "e1b2c3d4-0000-0000-0000-000000000001",
    "channelId": "c1b2c3d4-0000-0000-0000-000000000002",
    "messageId": "m1b2c3d4-0000-0000-0000-000000000003",
    "senderId": "u1b2c3d4-0000-0000-0000-000000000004",
    "clickAction": "FLUTTER_NOTIFICATION_CLICK"
  },
  "android": {
    "priority": "high",
    "notification": {
      "channelId": "nexus_messages_channel",
      "sound": "default",
      "clickAction": "FLUTTER_NOTIFICATION_CLICK"
    }
  },
  "apns": {
    "headers": {
      "apns-priority": "10"
    },
    "payload": {
      "aps": {
        "alert": {
          "title": "Alex Rivers in #general",
          "body": "Hey team, the Phase 2.8 deployment is ready!"
        },
        "badge": 1,
        "sound": "default",
        "content-available": 1
      }
    }
  }
}
```

### FCM Parameters
- **Priority**: Set to `high` (`apns-priority: 10`) for direct messages and mentions; `normal` (`apns-priority: 5`) for standard group traffic.
- **Collapse Key**: Configured as `channel:<channelId>` so multiple rapid messages in the same channel collapse into a single tray alert on the device.
- **TTL (Time to Live)**: Default set to **86,400 seconds (24 hours)**. Messages not delivered within 24 hours expire.

---

## 9. Backend Component Architecture

```
backend/src/modules/notification/
├── controllers/
│   ├── device.controller.ts
│   ├── notification-preference.controller.ts
│   └── notification.controller.ts
├── services/
│   ├── notification.service.ts
│   ├── device.service.ts
│   ├── notification-preference.service.ts
│   ├── recipient-resolver.service.ts
│   ├── preference-evaluator.service.ts
│   ├── fcm-payload-builder.service.ts
│   └── fcm-provider.service.ts
├── listeners/
│   └── push-notification-event.listener.ts
├── repositories/
│   ├── device.repository.ts
│   ├── notification-preference.repository.ts
│   └── notification.repository.ts
├── dtos/
│   ├── register-device.dto.ts
│   ├── update-device-token.dto.ts
│   ├── update-global-preference.dto.ts
│   ├── update-space-preference.dto.ts
│   └── update-channel-preference.dto.ts
├── providers/
│   └── firebase-admin.provider.ts
└── notification.module.ts
```

---

## 10. Security & Multi-Tenancy Governance

1. **Space & Channel Permission Verification**: Before resolving candidates for push delivery, `RecipientResolverService` verifies that candidate recipients possess active `SpaceMember` status and hold explicit `VIEW_CHANNEL` bitmask permissions.
2. **Device Token Ownership**: `DeviceService` ensures `userId` in `user_devices` strictly matches `req.user.id` extracted from validated JWT access tokens. Users cannot update or delete devices belonging to other accounts.
3. **Payload Sanitization**: Message content snippets in FCM payloads are truncated to 150 characters and stripped of HTML/script injection tags.
4. **Lock Screen Privacy Setting**: If user preferences specify `hidePreview = true`, notification title defaults to `"Nexus Notification"` and body displays `"New message received"`.
5. **Rate Limiting**: Device registration endpoints are rate-limited using `@nestjs/throttler` (max 10 requests per minute per IP/user) to prevent FCM token registration spam.

---

## 11. Performance & Scalability Strategy

1. **Asynchronous Non-Blocking Processing**: Push notification pipelines run entirely inside NestJS `EventEmitter2` event listeners with `async: true`. HTTP message response latency remains under **20ms**.
2. **Multicast Batching**: FCM SDK `sendEachForMulticast` sends notifications in batches of **500 tokens per request**, dramatically reducing external HTTP round-trips.
3. **Redis Token & Preference Caching**:
   - Active device tokens per user are cached in Redis: `cache:user:<userId>:devices`.
   - User notification preferences are cached in Redis: `cache:user:<userId>:notif_prefs`.
   - Cache invalidation occurs automatically when device tokens or preference endpoints are updated.
4. **Resilient Retry & Backoff**: Transient FCM API errors (HTTP 500, 503, rate limits) trigger exponential backoff retry up to 3 attempts. Permanent failures (invalid tokens) bypass retries and immediately queue token deletion.

---

## 12. Testing Strategy

### Unit Tests
- `PreferenceEvaluatorService`: Test all matrix combinations of Global, Space, Channel, Mute, and Mention Override rules.
- `RecipientResolverService`: Test member filtering, sender exclusion, blocked user exclusion, and channel permission checks.
- `FcmPayloadBuilderService`: Verify payload formatting for iOS, Android, and Web platforms.

### Integration Tests
- `DeviceController`: Test device registration, token refresh, and logout deletion with JWT authentication.
- `PushNotificationEventListener`: Simulate `MessageCreatedEvent` and assert that `sendEachForMulticast` is called with correctly resolved tokens and payloads.

### Simulation & Failure Scenarios
- **FCM Dry Run Mode**: Test FCM integration using `dryRun: true` in development/staging environments.
- **Invalid Token Recovery**: Mock FCM response returning `messaging/registration-token-not-registered` and verify automatic purging of stale token records from `user_devices`.

---

## 13. Future Enhancements

1. **Notification Scheduling**: Allow users to schedule DND mute windows or snooze notifications for specific channels for 1h, 8h, or 24h.
2. **Silent Notification Background Sync**: Deliver silent data-only FCM messages to trigger background channel state synchronization in Flutter without ringing.
3. **Notification Analytics & Delivery Tracking**: Track receipt and tap-through rates via analytics events emitted on Flutter tap routing.
4. **Localized Notification Templates**: Translate system notification strings based on user's preferred language (`user_preferences.language`).

---

## 14. Engineering Decisions & Trade-Off Analysis

### Decision 1: Firebase Cloud Messaging (FCM) vs Direct APNs/WebPush
- **Chosen**: Firebase Cloud Messaging (FCM).
- **Why**: FCM provides a unified, production-tested SDK for Android, iOS (via APNs bridge), and Web. Writing custom HTTP/2 APNs and WebPush clients adds significant maintenance overhead without performance benefits for our scale.

### Decision 2: Asynchronous Domain Events vs Synchronous Call in MessageService
- **Chosen**: Asynchronous Domain Events via `EventEmitter2`.
- **Why**: Synchronous notification dispatch inside `MessageService` would tie message creation response time to external FCM HTTP latency (100ms–1000ms). Asynchronous execution ensures zero impact on messaging throughput.

### Decision 3: Data-Dominant Payload vs Display-Only Notification
- **Chosen**: Data-Dominant Payload containing deep-link metadata (`spaceId`, `channelId`, `messageId`).
- **Why**: Display-only notifications do not trigger Flutter background handlers on iOS/Android. Data payloads give the Flutter client total control over local notification rendering, badge count updates, and deep-link tap navigation.

---

## 15. Completion Checklist

- [ ] Firebase Admin SDK dependencies added to `backend/package.json`.
- [ ] Prisma schema updated with `space_notification_preferences` and `channel_notification_preferences` models.
- [ ] Database migration generated and executed (`npx prisma migrate dev`).
- [ ] Redis caching layer integrated for device tokens and user notification preferences.
- [ ] `DeviceController` and `DeviceService` implemented for token lifecycle management.
- [ ] `PreferenceEvaluatorService` implemented and unit tested against all matrix rules.
- [ ] `RecipientResolverService` implemented with space isolation and RBAC permission checks.
- [ ] `FcmPayloadBuilderService` and `FcmProviderService` implemented.
- [ ] `PushNotificationEventListener` wired to domain events (`MessageCreatedEvent`, `MentionCreatedEvent`).
- [ ] Automatic invalid token cleanup mechanism verified.
- [ ] Comprehensive unit and integration test suite passing with >85% coverage.

---

## 16. Final Status & Technical Readiness

- **Architecture Readiness**: 100% — Fully aligned with Project Nexus Clean Architecture and modular monorepo patterns.
- **Subsystem Integration**: Seamlessly connects to Authentication, Spaces, Channels, Messages, Mentions, and Permissions without altering existing contracts.
- **Estimated Complexity**: Moderate (Clean event-driven design with well-defined preference evaluation rules).
- **Quality Assessment**: Production-ready architectural specification prepared for Phase 2.8 implementation.
