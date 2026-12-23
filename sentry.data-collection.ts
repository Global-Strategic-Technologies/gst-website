// Shared by sentry.client.config.ts and sentry.server.config.ts.
//
// SDK v11 replaced `sendDefaultPii` with `dataCollection`, and an UNSET
// `dataCollection` now collects user info (incl. inferred IP), cookies,
// request/response bodies and headers by default. Our legitimate-interest
// basis for running Sentry without consent depends on collecting no PII, so
// this pins the v10 `sendDefaultPii: false` baseline explicitly — taken
// verbatim from the v11 migration guide ("If you want to keep the v10 default
// behavior"). `userInfo: false` also keeps @sentry/astro's request handler
// from reporting `user.ip_address` (its `trackClientIp` follows it in v11).
//
// The `satisfies` below makes `astro check` fail when an SDK update adds a
// category, because an unset one is collected by default; each new key is
// then decided here. It mirrors @sentry/core's `ExhaustiveDataCollection`,
// which @sentry/astro does not re-export. `stackFrameVariables` is off (local
// variables can hold request data); `mcp` is off explicitly; `frameContextLines`
// keeps the SDK default of 5 source lines, which carry code, not visitor data.
import type * as Sentry from '@sentry/astro';

type DeepRequired<T> = T extends (...args: never) => unknown
  ? T
  : T extends object
    ? { [K in keyof T]-?: DeepRequired<T[K]> }
    : T;
type ExhaustiveDataCollection = DeepRequired<
  NonNullable<NonNullable<Parameters<typeof Sentry.init>[0]>['dataCollection']>
>;

const PII_HEADER_DENYLIST = ['forwarded', '-ip', 'remote-', 'via', '-user'];

export const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { deny: PII_HEADER_DENYLIST },
    response: { deny: PII_HEADER_DENYLIST },
  },
  httpBodies: [],
  urlQueryParams: { deny: PII_HEADER_DENYLIST },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  graphQL: { document: false, variables: false },
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies ExhaustiveDataCollection;
