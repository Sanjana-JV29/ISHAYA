import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
// relative base keeps the build deployable on GitHub Pages under /<repo>/
export default defineConfig({base:'./',plugins:[react()]})
