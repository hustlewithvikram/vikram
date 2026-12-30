# Deploying both portfolio experiences

This repository builds two independent static sites from the same source and branch.

## Site variants

| Netlify site | Custom domain | Build environment |
| --- | --- | --- |
| Professional portfolio | `vikram.is-a.dev` | `NEXT_PUBLIC_SITE_VARIANT=portfolio` |
| Open-world experience | `openworld.vikram.is-a.dev` | `NEXT_PUBLIC_SITE_VARIANT=openworld` |

Both sites use the repository's root directory, `npm run build`, and the generated `out` directory. Keep the build settings identical; only the site-level environment variable differs.

## Netlify setup

1. Keep the existing Netlify site connected to this repository and the production branch. Set `NEXT_PUBLIC_SITE_VARIANT` to `portfolio` for that site.
2. Create a second Netlify site connected to the same repository and production branch. Set `NEXT_PUBLIC_SITE_VARIANT` to `openworld`.
3. For both sites, use the root as the base directory, `npm run build` as the build command, and `out` as the publish directory. The repository pins Node.js 20 in `netlify.toml`.
4. Add `vikram.is-a.dev` to the existing portfolio site and `openworld.vikram.is-a.dev` to the second site.
5. For the new subdomain, copy the exact DNS target shown by Netlify for the second site into the is-a.dev domain registration. Do not guess the target.
6. Enable HTTPS for both custom domains after DNS verification.

## Important

- Do not change the existing main-domain DNS target until the professional portfolio build has deployed and passed its checks.
- Do not delete or move the world implementation. The default variant remains the open-world experience so an unset variable does not unexpectedly replace the current game site.
- Player position and game settings remain scoped to the open-world site's browser origin. A domain change creates a different local-storage origin; existing browser-local saves on the old origin do not automatically migrate.
