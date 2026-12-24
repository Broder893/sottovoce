# Put the sites online

Each site becomes a Cloudflare Worker with its own HTTPS address. A pharmacy also gets a small
server with storage (a Durable Object) for its key and its reservations. The source keeps the local
addresses: `npm run online` makes a copy in `dist/` with the public ones. The free plan is enough.

## Once

1. Create an account on https://dash.cloudflare.com.
2. Under **Workers & Pages**, look up your `workers.dev` subdomain. It is public and part of every
   address. Do not rename it later: the addresses of all your Workers would change.
3. Write that name in `sites.json`, as `"account"`, without `.workers.dev`.
4. Run `npx wrangler login` in this folder and accept in the browser. No key goes into the project.

Wrangler is Cloudflare's own tool. `npx` downloads it when needed; it is not a dependency.

## Every time

```shell
npm run build
npm run online                  # prepare dist/ and check it. Publishes nothing
npm run online -- --try         # optional: serve dist/ here, with Cloudflare's own engine
npm run online -- --deploy      # publish: the pharmacies first, then Sottovoce
npm run check -- --online       # the challenge's conformance check on the public addresses
```

Reservations and the pharmacies' keys survive a new version. Right after publishing, a file can
answer 404 for a minute or two, and a browser that already had the site open can keep the old code
for 10 minutes.

## What is different online

- Every page sends a Content-Security-Policy. Only the site's own code runs, and no other site can
  frame the page to steal a click on "Allow".
- The Workers' logs are off. Cloudflare still sees visitors' IP addresses and stores the
  pharmacies' keys. The page says so under "Limits".
- The limit of 12 searches in 10 minutes counts per connection. The server keeps only a code derived
  from the address, and deletes it after 10 minutes.
- The free plan gives a request 10 ms of processor time. In Cloudflare's engine on a local machine an
  answer took 3 to 7 ms, and the first one after a pause 8 to 13. If a pharmacy stops answering, look
  for "Exceeded CPU" under **Workers & Pages > the pharmacy > Metrics**.

## Take it down

`npx wrangler delete --config dist/<network>/wrangler.json` for each site. This also deletes its key
and its reservations.
