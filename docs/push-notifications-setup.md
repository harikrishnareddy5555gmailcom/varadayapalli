# Push Notifications Setup

The app code now supports in-app notifications plus mobile system notifications through Firebase Cloud Messaging.

Required deployment steps:

1. Create or open a Firebase project.
2. Add the Android app package `com.village.app`.
3. Download `google-services.json` from Firebase and place it at:
   `android/app/google-services.json`
4. Create a Firebase service account key JSON with permission to send FCM messages.
5. Add Supabase Edge Function secrets:

```bash
supabase secrets set FCM_SERVICE_ACCOUNT_JSON='<full service account json>'
supabase secrets set FCM_PROJECT_ID='<firebase project id>'
```

6. Apply the migration:

```bash
supabase db push
```

7. Deploy the Edge Function:

```bash
supabase functions deploy send-push-notification
```

8. Rebuild and distribute the Android app after adding `google-services.json`.

Users are prompted automatically in the mobile app for:

- notifications, so FCM can register the device token
- storage/file access, so downloads and reports can be saved
- GPS/location, so map and check-in features can use accurate coordinates

The app retries permission prompts responsibly after a denial instead of requiring users to hunt through settings. If a user permanently blocks a permission at the OS level, Android/iOS may still require them to re-enable it from system settings.

Notification behavior:

- Foreground: in-app toast plus a local system notification for incoming push events.
- Background: FCM displays the system notification using the `village_updates` Android channel.
- Terminated: FCM displays the system notification as long as `google-services.json`, the Supabase Edge Function, and the FCM service account secrets are configured.

Push notifications are sent after the in-app notification row is created. The device must have granted notification permission and registered an FCM token in `user_push_tokens`.
