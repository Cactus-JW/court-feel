// The site on Cloudflare (Workers static assets): the files of `vite build` and no server code.
// It is tried out beside Vercel first. Vercel serves both domains until a later pull request adds
// `domains` here, so nothing in this file can move the live sites.
//
// A Worker has one live branch, so there are two, each built by Cloudflare's own Git integration
// (Workers Builds, which spends none of GitHub's CI minutes):
//
//   Worker          live branch   deploy command             preview command (every other branch)
//   court-feel-dev  main          npm run cloudflare:dev     npm run cloudflare:preview
//   court-feel      release       npm run cloudflare:public  none: preview builds are off
//
// Both have the build command `npx vite build`: CI has checked the types. The public site still
// ships on a version tag, because `release` is still moved by release.yml only.
//
// The commands hand `dist` to Cloudflare's `cf` CLI, so npx can fetch it when it is needed and it is
// not a dependency. That is why the config is a plain function: the `defineConfig` helper of the
// docs only adds types, and it is imported from the package.
//
// Turned down: deploying from GitHub Actions. It spends CI minutes and keeps a Cloudflare token in
// GitHub.
export default ({ mode }: { mode?: string }) => ({
  worker: {
    // the default is the dev site, so a command that forgets `--mode public` never reaches the public one
    name: mode === 'public' ? 'court-feel' : 'court-feel-dev',
    compatibilityDate: '2026-12-17',
    // a workers.dev address for the site, and for its previews
    workersDev: true,
  },
});
