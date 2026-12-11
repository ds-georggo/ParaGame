import react from '@vitejs/plugin-react'
import os from 'node:os'
import path from 'node:path'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep Vite's dependency cache outside OneDrive; OneDrive file locks cause EPERM crashes
  cacheDir: path.join(os.tmpdir(), 'paragame-vite-cache'),
  optimizeDeps: {
    include: [
      'three',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/utils/SkeletonUtils.js',
      'three/addons/loaders/GLTFLoader.js',
    ],
  },
})
