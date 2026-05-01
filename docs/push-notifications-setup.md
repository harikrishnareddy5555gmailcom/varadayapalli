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

Users will be prompted for notification permission after login. Push notifications are sent only after permission is granted and the device token is registered.
