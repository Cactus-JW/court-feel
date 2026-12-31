// The site on Cloudflare (Workers static assets): the files of `vite build` and no server code.
// It is moving here from Vercel, one domain at a time. A Worker always has its workers.dev address.
// Which of our own domains it also serves is set in Cloudflare's dashboard, not here (see below).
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
// To move a domain here: in Cloudflare's dashboard, copy and delete its DNS record that points to
// Vercel, then add it to the Worker (Settings, Domains & Routes, Add, Custom Domain). To go back, remove
// it from the Worker and put the record back.
//
// Turned down: naming the domains here (`domains`). A deploy does not replace a DNS record that is
// already there: it fails (code 100117), after the new files are live. So every merge was red until
// somebody changed the DNS by hand. A deploy leaves the dashboard's domains alone when none are named.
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
