This is a fork from @seeck/parse-server-sendinblue-email-adapter

# @plr2388/parse-server-sendinblue-email-adapter

[![CI](https://github.com/PLR2388/parse-server-sendinblue-email-adapter/actions/workflows/ci.yml/badge.svg)](https://github.com/PLR2388/parse-server-sendinblue-email-adapter/actions/workflows/ci.yml)

Used to send Parse Server password reset emails and verification emails through [Brevo](https://www.brevo.com/) (formerly SendinBlue).

> **Note:** This adapter uses the official `@getbrevo/brevo` SDK (v6.x compatible) through one `BrevoClient` per adapter and `transactionalEmails.sendTransacEmail`. A send resolves with what the SDK returns, unchanged: in v6 that is the parsed body (`{ messageId }`).

> **Sendinblue is now Brevo.** Sendinblue renamed itself Brevo. This package keeps its old name; it uses Brevo's API through the `@getbrevo/brevo` SDK and the API key of your Brevo account.

### Installation
```
npm install @plr2388/parse-server-sendinblue-email-adapter --save
```

### Requirements

- Node.js: 22.13.0 or later (checked on Node 22, 24 and 26).
- Parse Server: 9 (`parse-server` `^9.0.0`, an optional peer dependency).
- Brevo SDK: `@getbrevo/brevo` 6 (`^6.4.0`), installed with this package.

### Sender domain

Authenticate the domain of `fromEmail` in your Brevo account before you send: add the domain under Settings > Senders, Domains, IPs > Domains, then let Brevo add its Brevo code, DKIM and DMARC records to your DNS, automatically or by hand. Authentication improves deliverability and protects your domain from spoofing. A domain of a free email service, such as `gmail.com`, cannot be authenticated, so do not use such an address as `fromEmail`. See Brevo's guide: [Authenticate your domain with Brevo](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC).

### Configuration
```javascript
var api = new ParseServer({
  ...
  // Your application name. It may appear into the subject and body of the emails that are sent.
  appName: "My App",
  // The options for the email adapter
  emailAdapter: {
    module: "@plr2388/parse-server-sendinblue-email-adapter",
    options: {
      // The API key of your Brevo account (required)
      // WARNING: USE ENVIRONMENT VARIABLE HERE !!! DO NOT EXPOSE YOUR API_KEY !!!
      apiKey: "YOUR_BREVO_API_KEY",
      // The default sender name (required)
      fromName: "The Sender",
      // The default sender email address (required)
      fromEmail: "email@yourdomain.com",
      // The languages preferences (required)
      translation: {
        default: "en", // default locale for templates and texts (required)
        locale: "locale" // the name of the property that stores the language of the user into the User table. It must be a two-letter language code: 'en', 'fr', 'de' etc. (optional)
      },

      /**
       * Options for the reset password emails
       */

      // Set it to use templates from your Brevo account (optional)
      passwordResetTemplateId: {
        en: 12345,  // the template id to use for english user
        fr: 67890   // the template id to use for french user
      },

      // 1. set the subject here, according to the languages you support.
      // Required only if passwordResetTemplateId is not defined.
      passwordResetSubject: {
        en: "Reset My Password on {{ params.appName }}",
        fr: "Réinitialiser mon mot de passe sur {{ params.appName }}"
      },
      // 2. set the plain text part here, according to the languages you support.
      // Required only if passwordResetTemplateId is not defined.
      passwordResetTextPart: {
        en: "Hello,\n\nYou requested to reset your password for {{ params.appName }}.\n\nPlease, click here to set a new password: {{ params.link }}",
        fr: "Bonjour,\n\nVous avez demandé la réinitialiser de votre mot de passe pour {{ params.appName }}.\n\nMerci de cliquer ici pour choisir un nouveau mot de passe : {{ params.link }}"
      },
      // 3. set the html text part here, according to the languages you support.
      // Required only if passwordResetTemplateId is not defined.
      passwordResetHtmlPart: {
        en: "Hi,<p>You requested to reset your password for <b>{{ params.appName }}</b>.</p><p>Please, click <a href=\"{{ params.link }}\">here</a> to set a new password.</p>",
        fr: "Bonjour,<p>Vous avez demandé la réinitialiser de votre mot de passe pour <b>{{ params.appName }}</b>.</p><p>Merci de cliquer <a href=\"{{ params.link }}\">ici</a> pour choisir un nouveau mot de passe.</p>"
      },

      /**
       * Options for the email verification emails
       */

      // Set it to use templates from your Brevo account (optional)
      verificationEmailTemplateId: {
        en: 12345,  // the template id to use for english user
        fr: 67890   // the template id to use for french user
      },

      // 1. set the subject here, according to the languages you support.
      // Required only if verificationEmailTemplateId is not defined.
      verificationEmailSubject: {
        en: "Verify your email",
        fr: "Vérifier votre adresse e-mail"
      },
      // 2. set the plain text part here, according to the languages you support.
      // Required only if verificationEmailTemplateId is not defined.
      verificationEmailTextPart: {
        en: "Hi,\n\nYou are being asked to confirm the e-mail address {{ params.email }} with {{ params.appName }}\n\nClick here to confirm it: {{ params.link }}",
        fr: "Bonjour,\n\nMerci de confirmer l'adresse e-mail {{ params.email }} avec {{ params.appName }}\n\nCliquez ici pour confirmer : {{ params.link }}"
      },
      // 3. set the html text part here, according to the languages you support.
      // Required only if verificationEmailTemplateId is not defined.
      verificationEmailHtmlPart: {
        en: "Hi,<p>You are being asked to confirm the e-mail address {{ params.email }} with <b>{{ params.appName }}</b></p><p>Click <a href=\"{{ params.link }}\">here</a> to confirm it.</p>",
        fr: "Bonjour,<p>Merci de confirmer l'adresse e-mail {{ params.email }} avec <b>{{ params.appName }}</b></p><p>Cliquez <a href=\"{{ params.link }}\">ici</a> pour confirmer.</p>"
      },
      
      // Pass host url if you needed (optional)
      hostUrl: serverUrl.replace( mountPath, "" ),

      // Optional: A callback function that returns the options used for sending
      // verification and password reset emails. The returned options are merged
      // with this options object.
      // If needed, this function can also return a promise for an options object.
      getIndividualOptions: function(targetOpts) {
        var toMail = targetOpts.to || (targetOpts.user && targetOpts.user.get("email"));
        if (toMail === "queen@buckingham.palace") {
          return {
            passwordResetSubject: {
              en: "Please reset your password your Highness",
              fr: "Veuillez réinitialiser votre mot de passe Votre Altesse"
            }
          };
        }
        return {};
      }
    }
  }
  ...
});
```

### What Parse Server passes to the adapter

Read from the source of Parse Server 9.12.0: `src/Controllers/UserController.js`, `src/cloud-code/Parse.Cloud.js` and `src/Adapters/AdapterLoader.js`.

- `sendVerificationEmail({ appName, link, user })`: `user` is the Parse user; the adapter reads its fields with `user.get(<field>)`. There is no `to`.
- `sendPasswordResetEmail({ appName, link, user })`: the same three fields. There is no `to`.
- `sendMail(data)`: called by `Parse.Cloud.sendEmail(data)` with the object your Cloud Code passes, unchanged, for example `{ from, to, subject, text }`. There is no `user`, `appName` or `link`, and `from` is ignored: the sender is `fromName` and `fromEmail`.
- Can be missing: `user.get("email")` in a password reset, when Parse Server found the user by a username and the user has no email (the adapter then has no address to send to); `html` in `sendMail`.
- Parse Server logs a rejected `sendVerificationEmail` or `sendPasswordResetEmail` as `Failed to send verification email` or `Failed to send password reset email`, and the user's request does not fail. `Parse.Cloud.sendEmail` returns the promise of `sendMail` to your Cloud Code.

### Errors

- A missing or wrong option throws an `Error` when the adapter factory is called, that is when Parse Server starts, never at send time. Its `.message` names what to set, for example: `SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.`
- A failed send prints one line with `console.log`: `SendinBlueAdapter send failed: <status> <message>`, with the API key replaced by `***`.
- The promise of the send function then rejects with the error of the Brevo SDK, unchanged. Parse Server logs a rejected verification or password reset email and does not fail the user's request; `Parse.Cloud.sendEmail` passes the rejection to your Cloud Code.

### Supported variables

The following variables in a template or a text in ParseServer options are replaced by their associated value automatically:

 - {{ params.email }}
 - {{ params.appName }}
 - {{ params.link }}
 - {{ params.linkShort }}
 - {{ params.username }}
 - {{ params.hostUrl }}

The variables **{{ params.email }}**, **{{ params.appName }}** and **{{ params.link }}** are automatically replaced with the email of the recipient, the name you provided for your application and the link to reset the password or to verify the email. Note that one space after **{{** et before **}}** is required.

It may happen, when you use a button in your templates for example, that Brevo prefixes the link automatically with a scheme (http:// or https://). In this case, use **{{ params.linkShort }}** instead of **{{ params.link }}** in your template.

You can use either templates, or texts to send the emails to reset password or to verify the account.

When you want to send the reset password emails: if you do not define the ids of the templates into **passwordResetTemplateId**, then passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart are required.

When you want to send the verification emails: if you do not define the ids of the templates into **verificationEmailTemplateId**, then verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart are required.

### Multilanguage
The option **translation.default** must contain the code of the language to use for the emails.

If you store the language of your users into a property of the user, assign the name of this property to the option **translation.locale**.

This way, when an email is sent, the adapter checks if a property to get the language of the user exists. If it does not exist, or it is not set, or there is no email template or text defined for the specific language of the user, it will use **translation.default** as the default language to send the emails.

This requires to use a two-letter language code to store the language of the user: "en", "fr", "de" etc.

To define a specific template id or text for a given language, just use the key/value pair like this when you define your templates ids or texts:

```javascript
// The templates ids of the emails sent to verify the account
verificationEmailTemplateId: {
  en: 12345, // the template id to use for english user
  fr: 67890  // the template id to use for french user
},
```

```javascript
// The subjects of the emails sent to reset password
passwordResetSubject: {
  en: "Reset My Password on {{ params.appName }}", // the subject to for english user
  fr: "Réinitialiser mon mot de passe sur {{ params.appName }}" // the subject to for french user
}
```

Same thing for the texts : passwordResetTextPart, passwordResetHtmlPart, verificationEmailSubject, verificationEmailTextPart, verificationEmailHtmlPart.

### Tests

The test file `spec/sendinblue_adapter_spec.js` includes unit tests that mock the Brevo API so they run without requiring live credentials. To run the tests:

```
npm test
```

All tests should pass without any external API key configuration.

### Maintenance

Dependency updates come from Dependabot, chosen over Renovate because it is built into GitHub: no app to install, and one configuration file, `.github/dependabot.yml`.

1. Every week, Dependabot opens at most two pull requests: one that groups the npm dependency updates, and one that groups the GitHub Actions updates.
2. The CI workflow runs on each of them: tests, lint and the package check on Node 22, 24 and 26.
3. Nothing merges a pull request automatically. The owner merges it by hand, only when every check is green; a pull request with a failing check stays open until a fix makes it green, or is closed.
4. A release is made from master: the owner sets the new version in `package.json`, adds it to `CHANGELOG.md` and pushes the tag `vX.Y.Z`; the Publish workflow then runs the tests and publishes the package to npm with provenance.
