import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// SUPABASE_URL and SUPABASE_ANON_KEY are read from .env or process env
// (no VITE_ prefix needed) and passed to the browser code as constants.
// Empty values turn cloud sync off.
export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }
  return {
    plugins: [react(), tailwindcss(), cloudflare()],
    define: {
      __SUPABASE_URL__: JSON.stringify(env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? ''),
      __SUPABASE_ANON_KEY__: JSON.stringify(env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY ?? ''),
    },
    server: { port: 5173, strictPort: false },
  }
})
