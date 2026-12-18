# Changelog

## 2.0.0 - 2026-12-18

- Configuration errors are now thrown as `Error` objects with the same texts as before; code that compared the thrown value to a string must now read `.message`.
- A failed send now prints one line, `SendinBlueAdapter send failed: <status> <message>`, instead of the whole SDK error, and never prints the API key.
- Node.js 22.13.0 or later is required (`engines` in `package.json`).
- Parse Server 9 is the supported version: `parse-server` `^9.0.0` is an optional peer dependency.
- The adapter uses `@getbrevo/brevo` 6; a send resolves with the parsed body of Brevo's reply (`{ messageId }`).
- Plain/html emails replace every occurrence of each placeholder, not only the first one.
- Plain/html verification and password reset emails fill in `{{ params.username }}` with the user's username.
- `getIndividualOptions` is called once per email, with the mail Parse Server passed.
- A `$&`, `$1` or other `String.replace` pattern in a value is sent as written.
- The npm package holds only `index.js`, `README.md`, `LICENSE` and `package.json`.

## 1.1.0 - 2026-01-04

- Replaced the `sib-api-v3-sdk` dependency with `@getbrevo/brevo` (`^3.0.1`).
- The README and the code comments say Brevo (formerly Sendinblue); the API key is the key of your Brevo account.
- Tests run with `jasmine` `^5.5.0` instead of `jasmine-node`; ESLint 9 reads `eslint.config.js`.

## 1.0.7 - 2023-06-07

- The README examples use the `{{ params.appName }}`, `{{ params.link }}` and `{{ params.email }}` placeholders instead of `%APP_NAME%`, `%LINK%` and `{EMAIL}`; the README says they work in the texts of the options as well as in templates.

## 1.0.6 - 2023-06-07

- The plain/html texts use the placeholders `{{ params.email }}`, `{{ params.appName }}`, `{{ params.link }}`, `{{ params.linkShort }}`, `{{ params.username }}` and `{{ params.hostUrl }}`, like a Brevo template, instead of `{EMAIL}`, `%APP_NAME%`, `%LINK%`, `%LINK_SHORT%`, `USERNAME` and `HOST_URL`.
- The README names the package `@plr2388/parse-server-sendinblue-email-adapter` and lists the supported variables.

## 1.0.5 - 2023-06-06

- The `params` sent with a template are named `appName`, `link`, `linkShort`, `username` and `hostUrl`, so a Brevo template reads them as `{{ params.appName }}` and so on.

## 1.0.4 - 2023-06-06

- Added `%` to the `params` sent with a template: `%APP_NAME%`, `%LINK%` and `%LINK_SHORT%`.
- Fixed the call `result.repace`, which threw when the `HOST_URL` placeholder was replaced in a text.

## 1.0.3 - 2023-06-06

- A template email is sent with `sendTransacEmail` and a `SendSmtpEmail` (`to`, `templateId`, `params`), not with the test-email calls of 1.0.1 and 1.0.2.
- The recipient name is the `firstName` of the user, or its `username`.

## 1.0.2 - 2023-06-06

- A template email is sent with `sendTestTemplate` instead of `sendTemplate`, which the SDK does not have.

## 1.0.1 - 2023-06-06

- A template email is built with `SendTestEmail` instead of `SendEmail`, which the SDK does not have.

## 1.0.0 - 2023-06-06

- The package is now `@plr2388/parse-server-sendinblue-email-adapter`, a fork of `@seeck/parse-server-sendinblue-email-adapter`; the repository moved to `PLR2388`.
- Uses `sib-api-v3-sdk` `^8.5.0`; dev dependencies `jasmine-node` `^3.0.0` and `eslint` `^8.42.0`.
- `index.js` and its spec are rewritten with `const` and arrow functions, with an ESLint configuration.

Versions before 1.0.0 were published by SEECK as `parse-server-sendinblue-adapter` (2017 to 2021); this package is a fork of it.
