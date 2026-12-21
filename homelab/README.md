# Dashy with Keycloak, SCIM and Valkey

Use Node 24 and Docker. Build with `homelab/image.sh my-dashy:local` and run
`npm run test:homelab`. Use this image for all three processes. This branch uses
the npm lockfile and the homelab entrypoint. The upstream Dockerfile, development
server and file-based examples are not deployment instructions for this branch.

* Run the default command on port 3000 twice behind TLS. Give each instance its own
  `NEXTAUTH_URL` (exact external HTTPS origin, no trailing slash), `HOMEPAGE_OIDC_CLIENT_ID`,
  `HOMEPAGE_OIDC_CLIENT_SECRET`, and the realm URL in `HOMEPAGE_OIDC_ISSUER`.
  Use confidential clients, standard flow, S256 PKCE and the exact callback
  `/api/auth/callback/homepage-oidc` on each origin. Preserve Host at the proxy.
  Set `HOMELAB_EDITOR=true` only on the private origin. Use the Keycloak group UUIDs
  as `ADMIN_GROUP_ID` and `USER_GROUP_ID` on both. Editors see unfiltered configuration.
* Run `node homelab/server.mjs` internally on port 8787 with a random
  `SCIM_TOKEN` of at least 32 characters. Allow only Keycloak to provision
  `/scim/v2` with this bearer token. Map externalId to the OIDC subject for
  users and the immutable Keycloak UUID for groups. Sync users before memberships.
* Set `VALKEY_HOST`, `VALKEY_PASSWORD` and optionally `VALKEY_PORT` on all
  instances. Restrict network access, persist Valkey with AOF and protect backups.
  It holds the SCIM directory at `homepage:v1`, dashboard documents at
  `dashy:v1:page:*`, short-lived sign-in attempts and private refresh grants.
  The first authorized root request imports any existing dashboard entries once.
  To migrate metric tiles provide their HTTPS destinations in `HOMELAB_WIDGETS`
  as a JSON array of objects with id, title and href. Configure the matching
  collector or standalone NetBird metric source separately.

On the private site, use the options panel for the interactive editor, key-value
editor or config as code. Save to Valkey. Each page is a versioned JSON value.
A stale revision returns 409. Use local page keys such as `tools.yml` with no
directory components. The suffix is for Dashy compatibility. No YAML file is read.
Use the group picker for pages, sections, widgets and items. The `visibleToGroups`
field stores SCIM group resource IDs. No selection inherits the parent's audience.
Any match within a selection is sufficient. Never put secrets in dashboard
configuration. Viewers receive the complete contents of visible widgets. Arbitrary
server-side URL proxies and user-data file routes are intentionally unavailable.

Dashy retains its upstream MIT license. The directory, session and metric modules
in this directory adapt code from [the Homepage fork](https://github.com/rdehne1607/homepage)
under the included GPLv3 license. This integration is distributed under GPLv3.

## Signing out

The viewer and editor end the linked Keycloak session on sign-out. The browser
then follows a 303 redirect to a fresh authorization request with PKCE and
`prompt=login`. Ordinary dashboard visits can still reuse an existing SSO
session. If Keycloak cannot confirm sign-out, Dashy clears its local session
and shows a warning instead of redirecting.
