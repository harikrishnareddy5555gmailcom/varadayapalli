// // Reuse the existing Supabase client
// // DO NOT create a new one

 //export { supabase } from "@/services/supabaseService";
 // Re-export the existing Supabase client created by the integration
export { supabase } from "@/integrations/supabase/client";
// import { createClient } from "@supabase/supabase-js"

// const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
// const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// export const supabase = createClient(supabaseUrl, supabaseKey)
// console.log(import.meta.env)