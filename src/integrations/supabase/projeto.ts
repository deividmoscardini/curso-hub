// Banco fixo do portal: projeto Supabase "Automação calendário".
//
// NÃO trocar por import.meta.env / process.env. Na publicação, o Lovable
// injeta as variáveis VITE_SUPABASE_* do backend dele (Lovable Cloud, outro
// banco, vazio) e ignora o .env do repositório — foi isso que derrubou o
// portal em 09/12/2026. URL e chave publishable são públicas: vão para o
// navegador de qualquer forma.
export const SUPABASE_URL_PORTAL = "https://voafeferhmlendftthlf.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY_PORTAL = "sb_publishable_e-JOk1178D4PP8nYhIF48g_cyIMU5zs";
