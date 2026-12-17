import {defineConfig} from 'vite'

export default defineConfig({
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // This is a client-only app. The React server directive has no effect.
        if(warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning)
      }
    }
  }
})
