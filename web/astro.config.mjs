import { defineConfig } from 'astro/config'

export default defineConfig({
  output: 'static',
  build: { format: 'directory', inlineStylesheets: 'never' },
  vite: {
    build: {
      assetsInlineLimit: 0,
      sourcemap: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/ },
              { name: 'motion', test: /[\\/]gsap[\\/]/ },
            ],
          },
        },
      },
    },
  },
})
