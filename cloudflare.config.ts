// The site on Cloudflare (Workers static assets): the files of `vite build` and no server code.
// The dev site is served from here. The public site is still served by Vercel, until a later pull
// request gives it its domain here too.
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
// A deploy puts the domain on the Worker, and with nobody to ask it replaces the DNS record that is
// there, which pointed to Vercel. To go back to Vercel, take `domains` out here, remove the domain from
// the Worker in Cloudflare's dashboard, and put back the CNAME record that Vercel's dashboard asks for.
//
// Turned down: deploying from GitHub Actions. It spends CI minutes and keeps a Cloudflare token in
// GitHub.
export default ({ mode }: { mode?: string }) => ({
  worker: {
    // the default is the dev site, so a command that forgets `--mode public` never reaches the public one
    name: mode === 'public' ? 'court-feel' : 'court-feel-dev',
    compatibilityDate: '2026-12-17',
    domains: mode === 'public' ? [] : ['court-feel-dev.jackzxq.dev'],
    // a workers.dev address for the site, and for its previews
    workersDev: true,
  },
});
