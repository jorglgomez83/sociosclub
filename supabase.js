// ======================================
// CONEXIÓN CON SUPABASE
// ======================================

const SUPABASE_URL = "https://tssxfmwcnheiwjxzvrbu.supabase.co";

const SUPABASE_KEY = "sb_publishable_SNfyQeH2EsxzU8YQdxF1Zw_kY87hWVs";

// Crear conexión
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);