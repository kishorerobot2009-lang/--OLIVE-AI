
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import fs from 'node:fs'

export default defineConfig({
  plugins: [react()],

  server: {
    host: '0.0.0.0',
    port: 5173,

    watch: {
      ignored: [
        '**/backend/**',
        '**/voice_env/**',
        '**/voice_output/**',
        '**/*.onnx',
        '**/*.onnx.json',
      ],
    },

    https: {
      key: fs.readFileSync('./10.218.46.19+2-key.pem'),
      cert: fs.readFileSync('./10.218.46.19+2.pem'),
    },

    proxy: {
      '/status': 'http://127.0.0.1:8000',
      '/chat': 'http://127.0.0.1:8000',
      '/speak': 'http://127.0.0.1:8000',
    },
  },
})
