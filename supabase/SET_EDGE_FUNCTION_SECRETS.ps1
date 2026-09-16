# ═══════════════════════════════════════════════════════════════════════════════
# Edge Function Secrets — Set these in Supabase Dashboard
# Dashboard → Project → Edge Functions → Manage Secrets
# OR run these commands with Supabase CLI:
# ═══════════════════════════════════════════════════════════════════════════════

# Run ALL of these in terminal (with Supabase CLI logged in and real values inserted):

supabase secrets set --project-ref vwuwhqchylhghkcjkyou `
  CLOUDINARY_CLOUD_NAME=dhs4naqqu `
  CLOUDINARY_API_KEY=254431279459143 `
  CLOUDINARY_API_SECRET=<CLOUDINARY_API_SECRET> `
  CLOUDINARY_CLOUD_NAME_1=dxhljfshj `
  CLOUDINARY_API_KEY1=456675141852768 `
  CLOUDINARY_API_SECRET1=<CLOUDINARY_API_SECRET_1> `
  CLOUDINARY_CLOUD_NAME_2=daomm4uqs `
  CLOUDINARY_API_KEY2=296961632593181 `
  CLOUDINARY_API_SECRET2=<CLOUDINARY_API_SECRET_2> `
  CLOUDINARY_CLOUD_NAME_3=dhsupqgmo `
  CLOUDINARY_API_KEY3=134561167481852 `
  CLOUDINARY_API_SECRET3=<CLOUDINARY_API_SECRET_3>

# Deploy edge functions:
# supabase functions deploy cloudinary-delete --project-ref vwuwhqchylhghkcjkyou

# ═══════════════════════════════════════════════════════════════════════════════
# OR set them manually in the Supabase Dashboard UI:
# Go to: https://supabase.com/dashboard/project/vwuwhqchylhghkcjkyou/functions
# Click "Manage secrets" and add each key-value pair below:
# ═══════════════════════════════════════════════════════════════════════════════

# Key                      Value
# ─────────────────────────────────────────────────────────────────────────────
# CLOUDINARY_CLOUD_NAME    dhs4naqqu
# CLOUDINARY_API_KEY       254431279459143
# CLOUDINARY_API_SECRET    <YOUR_CLOUDINARY_API_SECRET>
# CLOUDINARY_CLOUD_NAME_1  dxhljfshj
# CLOUDINARY_API_KEY1      456675141852768
# CLOUDINARY_API_SECRET1   <YOUR_CLOUDINARY_API_SECRET_1>
# CLOUDINARY_CLOUD_NAME_2  daomm4uqs
# CLOUDINARY_API_KEY2      296961632593181
# CLOUDINARY_API_SECRET2   <YOUR_CLOUDINARY_API_SECRET_2>
# CLOUDINARY_CLOUD_NAME_3  dhsupqgmo
# CLOUDINARY_API_KEY3      134561167481852
# CLOUDINARY_API_SECRET3   <YOUR_CLOUDINARY_API_SECRET_3>
